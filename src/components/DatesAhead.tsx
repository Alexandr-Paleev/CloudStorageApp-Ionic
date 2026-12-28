import { useQuery } from '@tanstack/react-query';
import { IonButton } from '@ionic/react';
import { useNavigate } from 'react-router';
import { useAuth } from '../contexts/AuthContext';
import { isNative } from '../native/shell';
import aiService from '../services/ai.service';
import {
  atMidnight,
  calendarFile,
  datesAhead,
  today,
  type DateAhead,
  type Day,
} from '../utils/dates-ahead';

const said = (day: Day) => atMidnight(day).toLocaleDateString(undefined, { dateStyle: 'long' });

/** Rounded: a day the clocks change is 23 or 25 hours long. */
function daysLeft(day: Day): string {
  const days = Math.round((+atMidnight(day) - +atMidnight(today())) / 86_400_000);
  return days === 0 ? 'today' : days === 1 ? 'tomorrow' : `in ${days} days`;
}

/* Under a name of its own rather than the file's: a download's name is an
   attribute, which Hotjar records (src/test/hotjar.ts). */
function saveToCalendar(date: DateAhead) {
  const url = URL.createObjectURL(new Blob([calendarFile(date)], { type: 'text/calendar' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'date.ics';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * The dates still ahead in the files of this account that are indexed: the
 * soonest in a line, the rest under it. Nothing is shown where there is none.
 */
const DatesAhead: React.FC = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { data: pieces = [] } = useQuery({
    queryKey: ['dates-ahead', user?.id],
    queryFn: () => aiService.piecesWithDates(user!.id, today()),
    enabled: !!user?.id,
  });

  const dates = datesAhead(pieces, today());
  const next = dates[0];
  if (!next) return null;

  return (
    <details className="smart-unreadable" data-testid="dates-ahead" data-hj-suppress="">
      <summary>
        Next date in your files: {said(next.day)}, {daysLeft(next.day)}
        {dates.length > 1 && ` (${dates.length - 1} more)`}
      </summary>
      <ul>
        {dates.map((date) => (
          <li key={`${date.day} ${date.fileId}`}>
            <span className="smart-unreadable-name">
              {said(date.day)}, {daysLeft(date.day)}: {date.fileName}
            </span>
            <span>“{date.line}”</span>
            <span>
              <IonButton size="small" fill="clear" onClick={() => navigate(`/file/${date.fileId}`)}>
                Open the file
              </IonButton>
              {/* A WebView does not save a file from a link like this one. */}
              {!isNative() && (
                <IonButton size="small" fill="clear" onClick={() => saveToCalendar(date)}>
                  Add to calendar
                </IonButton>
              )}
            </span>
          </li>
        ))}
      </ul>
    </details>
  );
};

export default DatesAhead;
