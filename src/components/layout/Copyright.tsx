import { Trans } from 'react-i18next';

export const ASYNTEX_URL = 'https://asyntexconsultancy.com/';

/** "Copyright © <year> Asyntex Solutions. All rights reserved.", with the name linking to the Asyntex site */
const Copyright = () => (
  <p>
    <Trans
      i18nKey="common.copyright"
      values={{ year: new Date().getFullYear() }}
      components={{ site: <a href={ASYNTEX_URL} target="_blank" rel="noopener noreferrer" className="text-primary" /> }}
    />
  </p>
);

export default Copyright;
