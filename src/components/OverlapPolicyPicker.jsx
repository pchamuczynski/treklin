import { OVERLAP_POLICIES } from '../domain/overlap';
import { useI18n } from '../i18n/useI18n';
import './OverlapPolicyPicker.css';

const POLICY_KEYS = { old: 'overlap.keepOld', new: 'overlap.keepNew', both: 'overlap.keepBoth' };

/** Radios for the global overlap choice. No selection means the user has not decided yet. */
const OverlapPolicyPicker = ({ policy, onChange, name = 'overlap-policy' }) => {
  const { t } = useI18n();
  return (
  <fieldset className="overlap-policy">
    <legend>{t('overlap.legend')}</legend>
    <p className="field-hint">{t('overlap.hint')}</p>
    {OVERLAP_POLICIES.map((option) => (
      <label key={option.id}>
        <input type="radio" name={name} checked={policy === option.id} onChange={() => onChange(option.id)} />
        {t(POLICY_KEYS[option.id])}
      </label>
    ))}
  </fieldset>
  );
};

export default OverlapPolicyPicker;
