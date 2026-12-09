import { activityName } from '../i18n/translate';
import { useI18n } from '../i18n/useI18n';
import ActivityIcon from './ActivityIcon';
import './ActivityFilter.css';

/** Checkboxes that narrow an imported workout list to the chosen activity types. */
const ActivityFilter = ({ types, selected, onToggle }) => {
  const { t } = useI18n();
  if (types.length === 0) return null;

  return (
    <div className="activity-filter" role="group" aria-label={t('filter.byType')}>
      <span className="activity-filter-label">{t('filter.activity')}</span>
      {types.map((activity) => (
        <label key={activity}>
          <input type="checkbox" checked={selected.has(activity)} onChange={() => onToggle(activity)} />
          <ActivityIcon activity={activity} size={14} />
          {activityName(activity)}
        </label>
      ))}
    </div>
  );
};

export default ActivityFilter;
