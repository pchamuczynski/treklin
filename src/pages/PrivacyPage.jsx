import { useEffect } from 'react';
import Brand from '../components/Brand';
import { useI18n } from '../i18n/useI18n';
import './PrivacyPage.css';

/**
 * Public privacy policy at /privacy.
 * Data is kept to show route progress, and so the operator can look up and correct an account.
 */
const PrivacyPage = () => {
  const { t } = useI18n();
  useEffect(() => {
    document.title = t('privacy.document');
    return () => {
      document.title = 'Treklin';
    };
  }, [t]);

  return (
    <main className="privacy-page">
      <a className="privacy-home" href="/" aria-label={t('privacy.home')}>
        <Brand />
      </a>
      <h1>{t('privacy.title')}</h1>
      <p>{t('privacy.updated')}</p>
      <p>{t('privacy.intro')}</p>

      <h2>{t('privacy.storeHeading')}</h2>
      <p>{t('privacy.storeIntro')}</p>
      <ul>
        <li>{t('privacy.storeAccount')}</li>
        <li>{t('privacy.storePeople')}</li>
        <li>{t('privacy.storeRoutes')}</li>
        <li>{t('privacy.storeApps')}</li>
      </ul>

      <h2>{t('privacy.useHeading')}</h2>
      <p>{t('privacy.useProgress')}</p>
      <p>{t('privacy.useFind')}</p>
      <p>{t('privacy.useFriends')}</p>
      <p>{t('privacy.useRoutes')}</p>
      <p>{t('privacy.useEmail')}</p>
      <p>{t('privacy.useAdmin')}</p>
      <p>{t('privacy.useThird')}</p>
      <p>{t('privacy.useMap')}</p>

      <h2>{t('privacy.keepHeading')}</h2>
      <p>{t('privacy.keep')}</p>
    </main>
  );
};

export default PrivacyPage;
