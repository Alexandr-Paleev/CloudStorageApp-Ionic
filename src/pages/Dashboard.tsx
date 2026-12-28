import { useNavigate, useParams } from 'react-router';
import {
  IonButton,
  IonContent,
  IonIcon,
  IonPage,
  IonRefresher,
  IonRefresherContent,
  IonText,
  IonToast,
} from '@ionic/react';
import { add, createOutline } from 'ionicons/icons';
import DashboardHeader from '../components/DashboardHeader';
import DatesAhead from '../components/DatesAhead';
import DeleteFileDialog from '../components/DeleteFileDialog';
import FileFilters, { type FileFiltersValue } from '../components/FileFilters';
import FileList from '../components/FileList';
import FolderActions from '../components/FolderActions';
import FolderBreadcrumbs from '../components/FolderBreadcrumbs';
import FolderGrid from '../components/FolderGrid';
import NewFolderDialog from '../components/NewFolderDialog';
import OfflineQueueBanner from '../components/OfflineQueueBanner';
import ReconnectDriveDialog from '../components/ReconnectDriveDialog';
import StorageMeter from '../components/StorageMeter';
import { useFileListing } from '../hooks/useFileListing';
import { useFolderTrail } from '../hooks/useFolderTrail';
import { useOfflineQueue } from '../hooks/useOfflineQueue';
import { useSearchIndex } from '../hooks/useSearchIndex';
import { useStorageMutations } from '../hooks/useStorageMutations';
import { useStorageUsage } from '../hooks/useStorageUsage';
import { needsDriveConnected } from '../services/googledrive-auth.service';
import { DEFAULT_DIRECTION, DEFAULT_SORT } from '../utils/file-query';
import type { Folder } from '../services/storage.service';
import { useProfile } from '../hooks/useProfile';
import UpgradeBanner from '../components/UpgradeBanner';
import { isDemoEmail } from '@cloud-storage/core/demo-address';
import { smartSearchIsOffered } from '../utils/smart-search.utils';
import { useState } from 'react';
import './Dashboard.css';

const Dashboard: React.FC = () => {
  const { profile } = useProfile();
  const navigate = useNavigate();
  const { folderId } = useParams<{ folderId?: string }>();
  const offlineQueue = useOfflineQueue();
  /* Which dialog is open, and about what. What each one asks, and what it
     does with the answer, is in the component that shows it. */
  const [showFolderAlert, setShowFolderAlert] = useState(false);
  const [fileToDelete, setFileToDelete] = useState<string | null>(null);
  const [folderMenu, setFolderMenu] = useState<Folder | null>(null);
  const [errorToast, setErrorToast] = useState<string | null>(null);
  /* News rather than a fault, so not red: a file the model cannot read is
     a normal file. */
  const [notice, setNotice] = useState<string | null>(null);
  const [filters, setFilters] = useState<FileFiltersValue>({
    search: '',
    sort: DEFAULT_SORT,
    direction: DEFAULT_DIRECTION,
    group: 'all',
    mode: 'name',
  });

  /* What the page shows and what it can change. Where each comes from, and
     what a change makes stale, is in the hook that holds it. */
  const listing = useFileListing(folderId, filters);
  const {
    items,
    searching,
    smartSearching,
    loading: listLoading,
    error: listError,
    hasNextPage,
    fetchNextPage,
    refreshPicture,
  } = listing;
  const { pending, unreadable, indexing, indexMissing, retryUnreadable } = useSearchIndex({
    /* Wherever search by meaning is offered, not only while one is on screen:
       a file nobody indexed is one that search and questions cannot find,
       and the button was out of sight until a search by meaning had run.
       Not for a demo account, once the profile says which this is.
       /api/ai/index refuses one, since anyone can open it, so "Index them"
       could do nothing there; its files come indexed instead (ADR 0013). */
    enabled: smartSearchIsOffered() && !!profile && !isDemoEmail(profile.email),
    onProblem: setErrorToast,
    onNotice: setNotice,
  });
  const { folder: currentFolder, path: folderPath, parentId } = useFolderTrail(folderId);
  const usage = useStorageUsage();
  const { renameFolder, deleteFolder, deleteFile, createFolder, drive } = useStorageMutations({
    folderId,
    onProblem: setErrorToast,
  });

  const openFolder = (id: string | null) => navigate(id ? `/dashboard/${id}` : '/dashboard');

  const handleRefresh = async (event: CustomEvent) => {
    await Promise.all([listing.refresh(), usage.refresh()]);
    (event.target as HTMLIonRefresherElement).complete();
  };

  return (
    <IonPage>
      <DashboardHeader
        /* At the root you are not inside a folder, and the bar said "Folder"
           anyway — on the dashboard, in the mobile header, and in the hero
           screenshot of the README. */
        title={folderId && currentFolder ? currentFolder.name : 'My Files'}
        onUp={folderId ? () => openFolder(parentId) : undefined}
        tier={profile?.tier}
      />

      <IonContent fullscreen className="ion-padding-horizontal">
        <IonRefresher slot="fixed" onIonRefresh={handleRefresh}>
          <IonRefresherContent />
        </IonRefresher>

        <div className="dashboard-header-spacer">
          <StorageMeter
            usedBytes={usage.usedBytes}
            storageLimit={usage.storageLimit}
            tier={profile?.tier}
          />

          <UpgradeBanner
            usedBytes={usage.usedBytes}
            storageLimit={usage.storageLimit}
            tier={profile?.tier}
            demo={isDemoEmail(profile?.email)}
          />

          <div className="dashboard-actions-grid">
            <IonButton
              className="premium-button"
              expand="block"
              onClick={() => navigate(folderId ? `/upload/${folderId}` : '/upload')}
            >
              <IonIcon icon={add} slot="start" aria-hidden="true" />
              Upload
            </IonButton>
            <IonButton
              color="light"
              className="premium-button new-folder-button"
              expand="block"
              onClick={() => setShowFolderAlert(true)}
            >
              <IonIcon icon={createOutline} slot="start" aria-hidden="true" />
              New Folder
            </IonButton>
          </div>

          <OfflineQueueBanner
            pending={offlineQueue.pending}
            discarded={offlineQueue.lastResult?.discarded ?? []}
            onRetry={() => offlineQueue.flush()}
          />

          {folderId && folderPath.length > 0 && (
            <FolderBreadcrumbs path={folderPath} onNavigate={openFolder} />
          )}

          <FileFilters
            value={filters}
            onChange={setFilters}
            /* Unknown until the search answers: an empty list before then said
               "No files match" and offered a search by meaning instead. */
            resultCount={listLoading ? undefined : items.files.length}
            /* An empty list after a failed search is not an empty result, and
               saying "nothing matches" about a search that never ran is the
               kind of small lie that makes the rest look unreliable. */
            searchFailed={!!listError}
          />

          {/* A demo account's files come indexed (api/demo/session.ts), so a
              visitor can ask them a question in the first minute, and the
              way there was an icon in the header with no word beside it.
              Whether they did come indexed this page cannot see (the index
              is asked about only for an account that may index), so the row
              invites and does not say so. */}
          {smartSearchIsOffered() && isDemoEmail(profile?.email) && (
            <div className="smart-index-row">
              <IonText color="medium">
                Ask these files a question, and see where each answer comes from.
              </IonText>
              <IonButton
                size="small"
                fill="outline"
                onClick={() => navigate('/ask')}
                data-testid="demo-ask"
              >
                Try it
              </IonButton>
            </div>
          )}

          {/* Of all the files, so at the top of them and not over a search. */}
          {smartSearchIsOffered() && !folderId && !searching && <DatesAhead />}

          {(pending?.length ?? 0) > 0 && (
            <div className="smart-index-row">
              <IonText color="medium">
                {pending!.length} file{pending!.length === 1 ? '' : 's'} not indexed yet
              </IonText>
              <IonButton size="small" fill="outline" disabled={!!indexing} onClick={indexMissing}>
                {indexing ? `Indexing ${indexing.done}/${indexing.total}` : 'Index them'}
              </IonButton>
            </div>
          )}

          {/* The files indexing will not take, said once with the reason, in
              place of a count that pressing "Index them" never lowered. Names
              are the owner's, so Hotjar does not record them. */}
          {unreadable.length > 0 && (
            <details className="smart-unreadable" data-testid="unreadable-files">
              <summary>
                {unreadable.length} file{unreadable.length === 1 ? '' : 's'} cannot be indexed
              </summary>
              <ul data-hj-suppress="">
                {unreadable.map((file) => (
                  <li key={file.id}>
                    <span className="smart-unreadable-name">{file.name}</span>
                    <span className="smart-unreadable-reason">{file.reason}</span>
                  </li>
                ))}
              </ul>
              <IonButton size="small" fill="clear" disabled={!!indexing} onClick={retryUnreadable}>
                Try these again
              </IonButton>
            </details>
          )}

          <FolderGrid
            folders={items.folders}
            onOpen={(folder) => navigate(`/dashboard/${folder.id}`)}
            onActions={setFolderMenu}
          />

          <FileList
            files={items.files}
            loading={listLoading}
            error={listError}
            searching={searching}
            smartSearching={smartSearching}
            hasFolders={items.folders.length > 0}
            hasNextPage={hasNextPage}
            onLoadMore={fetchNextPage}
            onOpen={(file) => navigate(`/file/${file.id}`)}
            onDelete={(file) => setFileToDelete(file.id!)}
            refreshPicture={refreshPicture}
          />
        </div>

        <FolderActions
          folder={folderMenu}
          onClose={() => setFolderMenu(null)}
          onRename={(folder, name) => renameFolder.mutate({ folder, name })}
          onDelete={(folder) => deleteFolder.mutate(folder)}
        />

        {/* Not for Drive asking to be connected again: the dialog below says
            that, and what can be done about it. */}
        <IonToast
          isOpen={deleteFile.isError && !needsDriveConnected(deleteFile.error)}
          message="Failed to delete file"
          duration={3000}
          color="danger"
        />

        <DeleteFileDialog
          fileId={fileToDelete}
          onDismiss={() => setFileToDelete(null)}
          onConfirm={(fileId) => deleteFile.mutate(fileId)}
        />

        <ReconnectDriveDialog
          blocked={drive.blocked}
          onDismiss={drive.dismiss}
          onConnect={drive.connect}
          onRemoveFromList={drive.removeFromList}
        />

        <NewFolderDialog
          isOpen={showFolderAlert}
          onDismiss={() => setShowFolderAlert(false)}
          onCreate={(name) => createFolder.mutate(name)}
        />

        <IonToast
          isOpen={!!errorToast}
          message={errorToast || 'An error occurred'}
          duration={3000}
          color="danger"
          onDidDismiss={() => setErrorToast(null)}
        />

        <IonToast
          isOpen={!!notice}
          message={notice ?? ''}
          duration={4000}
          color="dark"
          onDidDismiss={() => setNotice(null)}
        />
      </IonContent>
    </IonPage>
  );
};

export default Dashboard;
