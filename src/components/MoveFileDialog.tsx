import { IonAlert, type AlertInput } from '@ionic/react';
import { HIDDEN_FROM_HOTJAR } from '../analytics/hotjar';

interface MoveFileDialogProps {
  /** The places to choose from, made by `placesFor`, or null while nothing is
   *  asked. One array for as long as the dialog is open: another one clears
   *  the choice (NewFolderDialog). */
  places: AlertInput[] | null;
  onDismiss: () => void;
  /** Given the folder chosen, or null for the top. Not called for the place
   *  the file is in. */
  onMove: (folderId: string | null) => void;
}

/** The top, whose id is no id: a radio's value is a string. */
const TOP = '';

// eslint-disable-next-line react-refresh/only-export-components
export function placesFor(
  folders: { id: string; path: string }[],
  current: string | null | undefined
): AlertInput[] {
  return [{ id: TOP, path: 'My Files' }, ...folders].map(({ id, path }) => ({
    type: 'radio',
    label: path,
    value: id,
    checked: id === (current ?? TOP),
  }));
}

/** Asks which folder a file goes to. */
const MoveFileDialog: React.FC<MoveFileDialogProps> = ({ places, onDismiss, onMove }) => (
  <IonAlert
    isOpen={places !== null}
    onDidDismiss={onDismiss}
    htmlAttributes={HIDDEN_FROM_HOTJAR}
    header="Move to"
    inputs={places ?? []}
    buttons={[
      { text: 'Cancel', role: 'cancel' },
      {
        text: 'Move',
        handler: (chosen: string) => {
          if (!places?.find((place) => place.checked && place.value === chosen)) {
            onMove(chosen === TOP ? null : chosen);
          }
        },
      },
    ]}
  />
);

export default MoveFileDialog;
