import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useParams, useNavigate } from 'react-router';
import { isSafeHttpUrl } from '@cloud-storage/core/safe-url';
import { useId, useRef, useState } from 'react';
import {
  IonContent,
  IonHeader,
  IonPage,
  IonTitle,
  IonToolbar,
  IonButton,
  IonItem,
  IonInput,
  IonButtons,
  IonToast,
  IonSpinner,
  IonIcon,
  IonModal,
  IonActionSheet,
  IonGrid,
  IonRow,
  IonCol,
  IonText,
  type AlertInput,
} from '@ionic/react';
import {
  createOutline,
  trashOutline,
  arrowBack,
  linkOutline,
  shareSocialOutline,
  logoWhatsapp,
  logoFacebook,
  logoTwitter,
  paperPlaneOutline,
  documentTextOutline,
  cloudDownloadOutline,
  openOutline,
  folderOpenOutline,
} from 'ionicons/icons';
import { useAuth } from '../contexts/AuthContext';
import { useOfflineQueue } from '../hooks/useOfflineQueue';
import OfflineQueueBanner from '../components/OfflineQueueBanner';
import storageService from '../services/storage.service';
import shareService from '../services/share.service';
import googleDriveAuthService, { needsDriveConnected } from '../services/googledrive-auth.service';
import MoveFileDialog, { placesFor } from '../components/MoveFileDialog';
import PdfFrame from '../components/PdfFrame';
import ReconnectDriveDialog from '../components/ReconnectDriveDialog';
import ShareLinks from '../components/ShareLinks';
import { FileMetadata } from '../schemas/file.schema';
import { filesChanged } from '../utils/files-changed';
import { formatFileSize, formatDateTime } from '../utils/format.utils';
import { offerSystemShare, warnFeedback } from '../native/shell';
import './FileView.css';

/**
 * Providers whose files are opened where they live instead of previewed here.
 *
 * Google Drive and Dropbox store the address of the provider's own viewer, not
 * of the file. As an <img> it is a broken image, and as a frame it is refused
 * by the provider and by this app's Content-Security-Policy alike.
 */
const OPENED_IN_PLACE: Record<string, string> = {
  googledrive: 'Google Drive',
  dropbox: 'Dropbox',
};

/** R2 and Supabase Storage sign an address for an hour; ten minutes spare. */
const ADDRESS_GOOD_FOR_MS = 50 * 60 * 1000;

/** Text the page can show as it is. The name too: a browser often has no type
 *  for a .md or a .csv. */
const isText = (file: FileMetadata) =>
  /^text\/|^application\/json$/i.test(file.type) || /\.(txt|md|csv|json|log)$/i.test(file.name);

/** More than anyone reads in a preview, and little enough to draw at once. */
const MAX_TEXT_PREVIEW_BYTES = 1024 * 1024;

const FileView: React.FC = () => {
  const { fileId } = useParams<{ fileId: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const offlineQueue = useOfflineQueue();
  const titleId = useId();

  /* A rename queued offline has to be visible here, or the page keeps showing
     the old name and the only reasonable conclusion is that it did not work —
     so the user renames it again, and the queue grows a second entry for a
     decision they made once. */
  const queuedRename = offlineQueue.ops.find(
    (op): op is Extract<typeof op, { kind: 'renameFile' }> =>
      op.kind === 'renameFile' && op.fileId === fileId
  );
  const queuedName = queuedRename?.name;
  const [newName, setNewName] = useState('');
  const [showRenameModal, setShowRenameModal] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [showShareSheet, setShowShareSheet] = useState(false);
  const [shareLink, setShareLink] = useState<{ url: string; expiresAt: string } | null>(null);
  const [sharePending, setSharePending] = useState(false);
  const [copyToast, setCopyToast] = useState<{
    show: boolean;
    message: string;
    color: 'success' | 'danger';
  }>({
    show: false,
    message: '',
    color: 'success',
  });

  const {
    data: file,
    isLoading,
    dataUpdatedAt,
    refetch,
  } = useQuery<FileMetadata | null>({
    queryKey: ['file', fileId, user?.id],
    queryFn: () => {
      if (!fileId) throw new Error('File ID is required');
      if (!user?.id) throw new Error('User not authenticated');
      return storageService.getFileMetadata(fileId, user.id);
    },
    enabled: !!fileId && !!user?.id,
  });

  /* One more address for a picture that will not load: a signed one may have
     run out while the page stood open. A second failure is the picture
     itself — a HEIC photo in a browser that cannot show one, a broken file —
     and asking again signed a new address, which the browser downloaded in
     full and failed on again, for as long as the page was open. */
  const previewRetried = useRef<string | null>(null);
  const [previewBroken, setPreviewBroken] = useState<string | null>(null);
  const handlePreviewError = () => {
    if (previewRetried.current === fileId) {
      setPreviewBroken(fileId ?? null);
      return;
    }
    previewRetried.current = fileId ?? null;
    void refetch();
  };

  /* The file's own words, for a text. Not under the address, which is signed
     anew and names the same words. A provider that does not let the page read
     it leaves the page as it is for any other file: with no preview. */
  const { data: text, isLoading: textLoading } = useQuery({
    queryKey: ['text', fileId],
    queryFn: async () => {
      const response = await fetch(file!.download_url);
      if (!response.ok) throw new Error(`Could not read the text: ${response.status}`);
      return response.text();
    },
    enabled:
      !!file &&
      isText(file) &&
      file.size <= MAX_TEXT_PREVIEW_BYTES &&
      !OPENED_IN_PLACE[file.storage_type],
    staleTime: Infinity,
    retry: false,
  });

  /** The file is off the list: back to where it was listed. */
  const leaveDeleted = () => {
    filesChanged(queryClient, user?.id);
    navigate(file?.folder_id ? `/dashboard/${file.folder_id}` : '/dashboard');
  };

  const deleteMutation = useMutation({
    mutationFn: () => {
      if (!fileId) throw new Error('File ID is required');
      if (!user?.id) throw new Error('User not authenticated');
      const userId = user.id;

      return offlineQueue.runOrQueue({ kind: 'deleteFile', fileId }, () =>
        storageService.deleteFile(fileId, userId)
      );
    },
    /* Without this TanStack pauses the mutation while the browser reports no
       network and never calls mutationFn at all — the change would live only
       in this tab's memory, and a reload would lose it. The queue in
       services/mutation-queue.ts is what makes it durable, and it only gets
       the chance if the attempt is actually made. */
    networkMode: 'always' as const,

    onSuccess: leaveDeleted,
  });

  /* The deletion stopped because Google Drive is not connected any more
     (ReconnectDriveDialog asks what to do). Read from the mutation, as the
     failure toast is: one state says which of the two the page shows. */
  const driveBlocked = deleteMutation.isError && needsDriveConnected(deleteMutation.error);
  const deleteFailed = deleteMutation.isError && !driveBlocked;

  /* The other answer to a file Drive will not let go of: off this list, and
     left in Drive. Not through the queue, because it answers a deletion that
     has just been tried online. */
  const leaveInDriveMutation = useMutation({
    mutationFn: () => {
      if (!fileId) throw new Error('File ID is required');
      if (!user?.id) throw new Error('User not authenticated');
      return storageService.forgetFile(fileId, user.id);
    },
    onSuccess: leaveDeleted,
  });

  /* Asked in the press itself, as the upload page asks it, so the window
     Google opens is not taken for a pop-up nobody asked for. */
  const handleConnectDrive = async () => {
    deleteMutation.reset();
    try {
      await googleDriveAuthService.authorize();
    } catch (err) {
      setCopyToast({
        show: true,
        message: err instanceof Error ? err.message : 'Google Drive was not connected',
        color: 'danger',
      });
      return;
    }
    deleteMutation.mutate();
  };

  const renameMutation = useMutation({
    mutationFn: (name: string) => {
      if (!fileId) throw new Error('File ID is required');
      if (!user?.id) throw new Error('User not authenticated');
      const userId = user.id;

      /* A rename typed on a train is the change most worth keeping: it costs
         nothing to send later, and losing it means typing it again. */
      return offlineQueue.runOrQueue({ kind: 'renameFile', fileId, name }, () =>
        storageService.renameFile(fileId, userId, name)
      );
    },
    /* Without this TanStack pauses the mutation while the browser reports no
       network and never calls mutationFn at all — the change would live only
       in this tab's memory, and a reload would lose it. The queue in
       services/mutation-queue.ts is what makes it durable, and it only gets
       the chance if the attempt is actually made. */
    networkMode: 'always' as const,

    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['file', fileId, user?.id] });
      filesChanged(queryClient, user?.id);
      setShowRenameModal(false);
    },
  });

  const [places, setPlaces] = useState<AlertInput[] | null>(null);
  const failed = (message: string) => setCopyToast({ show: true, message, color: 'danger' });

  /* The folders first, then the question: a list that arrived under an open
     dialog would clear what was chosen in it. */
  const handleMove = async () => {
    if (!user?.id) return;
    try {
      setPlaces(placesFor(await storageService.listFolderPaths(user.id), file?.folder_id));
    } catch {
      failed('Failed to read your folders');
    }
  };

  /* Not through the offline queue: the folder can be gone by the time the
     network is back. */
  const moveMutation = useMutation({
    mutationFn: (folderId: string | null) => {
      if (!fileId) throw new Error('File ID is required');
      if (!user?.id) throw new Error('User not authenticated');
      return storageService.moveFile(fileId, user.id, folderId);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['file', fileId, user?.id] });
      filesChanged(queryClient, user?.id);
      setCopyToast({ show: true, message: 'Moved', color: 'success' });
    },
    onError: () => failed('Failed to move'),
  });

  const handleRename = () => {
    if (file) {
      setNewName(queuedName ?? file.name);
      setShowRenameModal(true);
    }
  };

  const handleRenameSubmit = () => {
    if (newName.trim()) {
      renameMutation.mutate(newName.trim());
    }
  };

  const handleDelete = () => {
    /* The one place in this app where a tap starts something irreversible. A
       phone can say that in a way a dialog cannot. */
    warnFeedback();
    setShowDeleteModal(true);
  };

  const getDownloadUrl = () => {
    if (!file) return undefined;
    return file.download_url;
  };

  const handleDownload = async () => {
    const url = getDownloadUrl();
    if (!url) return;
    if (Date.now() - dataUpdatedAt < ADDRESS_GOOD_FOR_MS) {
      window.open(url, '_blank');
      return;
    }

    /* The page stood open past the signature's hour, and the address opened
       an error. The tab is opened in the press and sent on once there is a
       new address: opened after the wait, it is a pop-up, and Safari stops it. */
    const tab = window.open('', '_blank');
    const { data: fresh } = await refetch();
    const address = fresh?.download_url ?? url;
    // The blank tab is of the page's own origin, as PdfFrame's frame is.
    if (tab && isSafeHttpUrl(address)) tab.location.href = address;
    else window.open(address, '_blank');
  };

  /**
   * A share link, created on demand and reused for the rest of the visit, or
   * until a link of this file is revoked: see where the list is rendered.
   *
   * Sharing download_url directly, as this page used to, meant handing out
   * either a permanent unrevocable URL (Cloudinary, Dropbox) or a signed one
   * that dies in an hour (R2, Supabase Storage). A share link expires on a
   * known schedule and its owner can revoke it.
   */
  const ensureShareLink = async (): Promise<string | null> => {
    if (shareLink) return shareLink.url;
    if (!fileId) return null;

    setSharePending(true);
    try {
      const link = await shareService.createLink(fileId);
      setShareLink(link);
      queryClient.invalidateQueries({ queryKey: ['shareLinks', fileId] });
      return link.url;
    } catch (err) {
      setCopyToast({
        show: true,
        message: err instanceof Error ? err.message : 'Failed to create share link',
        color: 'danger',
      });
      return null;
    } finally {
      setSharePending(false);
    }
  };

  const handleCopyLink = async () => {
    const url = await ensureShareLink();
    if (!url) return;

    /* On a device this is the system share sheet, which is where a person
       expects a link to go — into Messages, or Mail, or whatever they actually
       use. Copying to a clipboard they then have to paste somewhere is what a
       web page does because it has no other option. Returns false wherever
       there is no sheet, and the clipboard below is the fallback rather than a
       second-best. */
    if (await offerSystemShare(url, file?.name ?? 'Shared file')) return;

    try {
      await navigator.clipboard.writeText(url);
      setCopyToast({
        show: true,
        message: 'Share link copied — expires in 7 days',
        color: 'success',
      });
    } catch {
      /* The link was made. Safari lets a page copy only for a moment after a
         press, and making the link can outlast it; the next press has the
         link already. */
      setCopyToast({
        show: true,
        message: 'The link is ready, but was not copied. Press Copy Link again.',
        color: 'danger',
      });
    }
  };

  const handleSocialShare = async (platform: 'telegram' | 'whatsapp' | 'facebook' | 'x') => {
    const url = await ensureShareLink();
    if (!file || !url) return;

    const text = `Check out ${file.name}`;
    let shareUrl = '';

    switch (platform) {
      case 'telegram':
        shareUrl = `https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}`;
        break;
      case 'whatsapp':
        shareUrl = `https://wa.me/?text=${encodeURIComponent(text + ' ' + url)}`;
        break;
      case 'facebook':
        shareUrl = `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`;
        break;
      case 'x':
        shareUrl = `https://twitter.com/intent/tweet?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}`;
        break;
    }

    if (shareUrl) {
      window.open(shareUrl, '_blank');
    }
  };

  const isImage = file?.type?.startsWith('image/') ?? false;
  const downloadUrl = getDownloadUrl();
  const openedIn = file ? OPENED_IN_PLACE[file.storage_type] : undefined;
  /* Drive stores its own viewer, which asks anyone but the owner to request
     access, so a link made here would look like a share and open nothing. The
     share route refuses one too. Dropbox stores a public link, which works. */
  const sharedByLink = file?.storage_type !== 'googledrive';
  const isPDF =
    file?.type === 'application/pdf' ||
    file?.name?.toLowerCase().endsWith('.pdf') ||
    downloadUrl?.toLowerCase().split('?')[0]?.endsWith('.pdf');

  if (isLoading) {
    return (
      <IonPage>
        <IonHeader className="ion-no-border">
          <IonToolbar>
            <IonButtons slot="start">
              <IonButton onClick={() => navigate(-1)} color="dark" aria-label="Back">
                <IonIcon icon={arrowBack} aria-hidden="true" />
              </IonButton>
            </IonButtons>
          </IonToolbar>
        </IonHeader>
        <IonContent className="ion-padding">
          <OfflineQueueBanner
            pending={offlineQueue.pending}
            discarded={offlineQueue.lastResult?.discarded ?? []}
            onRetry={() => offlineQueue.flush()}
          />

          <div className="file-view-loader">
            <IonSpinner color="primary" aria-label="Loading file" />
          </div>
        </IonContent>
      </IonPage>
    );
  }

  if (!file) {
    return (
      <IonPage>
        <IonHeader className="ion-no-border">
          <IonToolbar>
            <IonButtons slot="start">
              <IonButton onClick={() => navigate(-1)} color="dark" aria-label="Back">
                <IonIcon icon={arrowBack} aria-hidden="true" />
              </IonButton>
            </IonButtons>
            <IonTitle>File Not Found</IonTitle>
          </IonToolbar>
        </IonHeader>
        <IonContent className="ion-padding">
          <div className="file-not-found">
            <p>File not found or access denied.</p>
          </div>
        </IonContent>
      </IonPage>
    );
  }

  return (
    <IonPage>
      <IonHeader className="ion-no-border">
        <IonToolbar>
          <IonButtons slot="start">
            <IonButton onClick={() => navigate(-1)} color="dark" aria-label="Back">
              <IonIcon icon={arrowBack} aria-hidden="true" />
            </IonButton>
          </IonButtons>
          {/* The file's name and the file itself, below, are the owner's:
              kept out of what Hotjar records. */}
          <IonTitle id={titleId} data-hj-suppress="">
            {queuedName ?? file.name}
          </IonTitle>
        </IonToolbar>
      </IonHeader>

      <IonContent fullscreen>
        <div className="file-view-container">
          <div className="bg-gradient-mesh preview-area" data-hj-suppress="">
            {openedIn ? (
              <div className="preview-placeholder">
                <div className="preview-icon-box">
                  <IonIcon icon={openOutline} className="preview-icon" aria-hidden="true" />
                </div>
                <IonText color="dark">
                  <h2 className="preview-title">Kept in {openedIn}</h2>
                  <p className="preview-type">It opens in {openedIn} itself.</p>
                </IonText>
              </div>
            ) : isImage && downloadUrl && previewBroken !== fileId ? (
              /* Named by the title above, which is the file's name: an alt
                 holding it would be what Sentry reads when the picture is
                 tapped. */
              <img
                src={downloadUrl}
                aria-labelledby={titleId}
                className="preview-image"
                onError={handlePreviewError}
              />
            ) : isPDF && downloadUrl ? (
              <div className="preview-pdf-container">
                <PdfFrame url={downloadUrl} />
              </div>
            ) : textLoading ? (
              <IonSpinner color="primary" aria-label="Loading preview" />
            ) : text ? (
              /* As text, whatever is in it: an HTML file is shown, not run.
                 Focusable, so that a keyboard can scroll it. */
              // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
              <pre className="preview-text" tabIndex={0} aria-labelledby={titleId} role="region">
                {text}
              </pre>
            ) : (
              <div className="preview-placeholder">
                <div className="preview-icon-box">
                  <IonIcon icon={documentTextOutline} className="preview-icon" aria-hidden="true" />
                </div>
                <IonText color="dark">
                  <h2 className="preview-title">No preview</h2>
                  <p className="preview-type">{file.type || 'Unknown Type'}</p>
                </IonText>
              </div>
            )}
          </div>

          <div className="ion-padding-horizontal">
            <div className="glass-card metadata-card">
              <IonGrid className="metadata-grid">
                <IonRow>
                  <IonCol size="6">
                    <IonText color="medium" className="metadata-label">
                      Created
                    </IonText>
                    <div className="metadata-value">{formatDateTime(file.created_at)}</div>
                  </IonCol>
                  <IonCol size="6">
                    <IonText color="medium" className="metadata-label">
                      Size
                    </IonText>
                    <div className="metadata-value">{formatFileSize(file.size)}</div>
                  </IonCol>
                </IonRow>
              </IonGrid>
            </div>

            <div className="actions-container">
              <IonButton
                expand="block"
                className="premium-button download-button"
                onClick={handleDownload}
              >
                <IonIcon
                  icon={openedIn ? openOutline : cloudDownloadOutline}
                  slot="start"
                  aria-hidden="true"
                />
                {openedIn ? `Open in ${openedIn}` : 'Download Original'}
              </IonButton>

              <IonGrid className="action-grid">
                <IonRow>
                  {sharedByLink && (
                    <>
                      <IonCol size="6">
                        <IonButton
                          expand="block"
                          fill="outline"
                          onClick={() => setShowShareSheet(true)}
                          className="action-button"
                        >
                          <IonIcon icon={shareSocialOutline} aria-hidden="true" />
                          <span className="action-button-label">Share</span>
                        </IonButton>
                      </IonCol>
                      <IonCol size="6">
                        <IonButton
                          expand="block"
                          fill="outline"
                          onClick={handleCopyLink}
                          disabled={sharePending}
                          className="action-button"
                        >
                          <IonIcon icon={linkOutline} aria-hidden="true" />
                          <span className="action-button-label">Copy Link</span>
                        </IonButton>
                      </IonCol>
                    </>
                  )}
                  <IonCol size="6">
                    <IonButton
                      expand="block"
                      fill="outline"
                      onClick={handleRename}
                      className="action-button"
                    >
                      <IonIcon icon={createOutline} aria-hidden="true" />
                      <span className="action-button-label">Rename</span>
                    </IonButton>
                  </IonCol>
                  <IonCol size="6">
                    <IonButton
                      expand="block"
                      fill="outline"
                      onClick={handleMove}
                      disabled={moveMutation.isPending}
                      className="action-button"
                    >
                      <IonIcon icon={folderOpenOutline} aria-hidden="true" />
                      <span className="action-button-label">Move</span>
                    </IonButton>
                  </IonCol>
                  <IonCol size="6">
                    <IonButton
                      expand="block"
                      fill="outline"
                      color="danger"
                      onClick={handleDelete}
                      disabled={deleteMutation.isPending}
                      className="delete-button"
                    >
                      {!deleteMutation.isPending ? (
                        <>
                          <IonIcon icon={trashOutline} aria-hidden="true" />
                          <span className="action-button-label">Delete</span>
                        </>
                      ) : (
                        <IonSpinner name="crescent" aria-label="Working" />
                      )}
                    </IonButton>
                  </IonCol>
                </IonRow>
              </IonGrid>

              {shareLink && (
                <IonText color="medium">
                  {/* Says what revoking actually does. For files on providers
                      that serve permanent public URLs (Cloudinary, Dropbox)
                      the direct file address keeps working once someone has
                      opened it — promising a clean revoke here would be a lie. */}
                  <p className="share-note">
                    Anyone with this link can download the file until{' '}
                    {formatDateTime(shareLink.expiresAt)}. Revoking stops the link from opening — it
                    cannot take back a file someone has already downloaded.
                  </p>
                </IonText>
              )}

              {!sharedByLink && (
                <IonText color="medium">
                  <p className="share-note">
                    Share it from Google Drive. A link from here would ask the person you send it to
                    for access to your Drive.
                  </p>
                </IonText>
              )}

              {/* A revoke makes the page forget the link it holds, so that the
                  next Copy or Share makes a new one. It cannot tell which of
                  the links in the list is its own: making one hands back an
                  address and an expiry, and the list has ids and no
                  addresses. So any revoke does it, and the worst that costs
                  is one link more than was needed. Keeping it cost a link
                  that opens nothing, handed over as one that works. */}
              {fileId && sharedByLink && (
                <ShareLinks fileId={fileId} onRevoked={() => setShareLink(null)} />
              )}
            </div>
          </div>
        </div>

        <IonActionSheet
          isOpen={showShareSheet}
          onDidDismiss={() => setShowShareSheet(false)}
          header="Share via"
          buttons={[
            {
              text: 'Telegram',
              icon: paperPlaneOutline,
              handler: () => handleSocialShare('telegram'),
            },
            { text: 'WhatsApp', icon: logoWhatsapp, handler: () => handleSocialShare('whatsapp') },
            { text: 'Facebook', icon: logoFacebook, handler: () => handleSocialShare('facebook') },
            { text: 'X', icon: logoTwitter, handler: () => handleSocialShare('x') },
            { text: 'Cancel', role: 'cancel' },
          ]}
        />

        <IonModal
          isOpen={showDeleteModal}
          onDidDismiss={() => setShowDeleteModal(false)}
          className="glass-modal"
          breakpoints={[0, 0.4]}
          initialBreakpoint={0.4}
        >
          <IonContent className="ion-padding">
            <div style={{ textAlign: 'center', paddingTop: '20px', paddingBottom: '30px' }}>
              <div
                style={{
                  width: '60px',
                  height: '60px',
                  background: 'rgba(239, 68, 68, 0.1)',
                  borderRadius: '50%',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  margin: '0 auto 16px',
                }}
              >
                <IonIcon
                  icon={trashOutline}
                  color="danger"
                  style={{ fontSize: '32px' }}
                  aria-hidden="true"
                />
              </div>
              <IonText color="dark">
                <h2 style={{ fontSize: '20px', fontWeight: '700', marginBottom: '8px' }}>
                  Delete File?
                </h2>
                <p style={{ fontSize: '14px', color: '#64748b', marginBottom: '24px' }}>
                  Are you sure you want to delete <b data-hj-suppress="">{file?.name}</b>?<br />
                  This action cannot be undone.
                </p>
              </IonText>
              <IonGrid>
                <IonRow>
                  <IonCol size="6">
                    <IonButton
                      expand="block"
                      fill="outline"
                      color="medium"
                      onClick={() => setShowDeleteModal(false)}
                      style={{ height: '48px', '--border-radius': '12px' }}
                    >
                      Cancel
                    </IonButton>
                  </IonCol>
                  <IonCol size="6">
                    <IonButton
                      expand="block"
                      color="danger"
                      onClick={() => {
                        setShowDeleteModal(false);
                        deleteMutation.mutate();
                      }}
                      style={{ height: '48px', '--border-radius': '12px' }}
                    >
                      Delete
                    </IonButton>
                  </IonCol>
                </IonRow>
              </IonGrid>
            </div>
          </IonContent>
        </IonModal>

        <IonModal
          isOpen={showRenameModal}
          onDidDismiss={() => setShowRenameModal(false)}
          className="glass-modal"
          breakpoints={[0, 0.45]}
          initialBreakpoint={0.45}
        >
          <IonContent className="ion-padding">
            <h2 className="rename-title">Rename File</h2>
            <div className="custom-input has-focus">
              <IonItem lines="none">
                <IonInput
                  data-hj-suppress=""
                  value={newName}
                  onIonInput={(e) => setNewName(e.detail.value!)}
                  placeholder="Enter new name"
                />
              </IonItem>
            </div>
            <div style={{ paddingBottom: '30px' }}>
              <IonButton
                className="premium-button save-button"
                expand="block"
                onClick={handleRenameSubmit}
                disabled={!newName.trim() || renameMutation.isPending}
              >
                {renameMutation.isPending ? 'Renaming...' : 'Save Changes'}
              </IonButton>
            </div>
          </IonContent>
        </IonModal>

        <MoveFileDialog
          places={places}
          onDismiss={() => setPlaces(null)}
          onMove={(folderId) => moveMutation.mutate(folderId)}
        />

        <ReconnectDriveDialog
          blocked={driveBlocked ? 'file' : null}
          onDismiss={() => {
            if (driveBlocked) deleteMutation.reset();
          }}
          onConnect={handleConnectDrive}
          onRemoveFromList={() => {
            deleteMutation.reset();
            leaveInDriveMutation.mutate();
          }}
        />

        {/* Not for Drive asking to be connected again: the dialog above says
            that, and what can be done about it. */}
        <IonToast
          isOpen={deleteFailed || leaveInDriveMutation.isError || renameMutation.isError}
          message={
            deleteFailed || leaveInDriveMutation.isError
              ? 'Failed to delete'
              : /* What the name breaks, in the rule's own words. */
                renameMutation.error?.name === 'NameRuleError'
                ? renameMutation.error.message
                : 'Failed to rename'
          }
          duration={3000}
          color="danger"
        />
        <IonToast
          isOpen={copyToast.show}
          message={copyToast.message}
          duration={2000}
          color={copyToast.color}
          onDidDismiss={() => setCopyToast({ ...copyToast, show: false })}
        />
      </IonContent>
    </IonPage>
  );
};

export default FileView;
