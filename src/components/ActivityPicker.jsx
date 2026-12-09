import { activityName } from '../i18n/translate';
import { useI18n } from '../i18n/useI18n';
import ActivityIcon from './ActivityIcon';
import './ActivityPicker.css';

/** Grid of checkable activities, each with its pictogram. */
const ActivityPicker = ({ label, options, selected, onToggle, invalid = false }) => {
  useI18n();
  return (
  <div className="activity-picker" role="group" aria-label={label} aria-invalid={invalid || undefined}>
    {options.map((activity) => (
      <label key={activity} className="activity-option">
        <input type="checkbox" checked={selected.includes(activity)} onChange={(e) => onToggle(activity, e.target.checked)} />
        <ActivityIcon activity={activity} size={18} />
        {activityName(activity)}
      </label>
    ))}
  </div>
  );
};

export default ActivityPicker;
