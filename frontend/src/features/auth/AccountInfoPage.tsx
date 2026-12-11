import { Link } from 'react-router-dom';
import AuthFrame from './AuthFrame';

export default function AccountInfoPage({ privacy = false }: { privacy?: boolean }) {
  return <AuthFrame title={privacy ? 'Privacy notice' : 'Terms of use'} backTo="/signup" wide>
    {privacy ? <>
      <p>Privacy Vault stores your account details, file metadata, protected file blobs, share settings and security activity so you can manage your files and share access.</p>
      <p>For this installation, verification and password-reset emails are captured in the operator’s local MailHog inbox. They are not sent to external email providers.</p>
      <p>Learning is optional. Accept consent on Learn to contribute model updates derived from your own file metadata. You can withdraw consent there. Withdrawal stops future participation; earlier model updates and audit history remain.</p>
      <p>Use Settings to update your details or erase your account. Ask the installation operator about hosting, backups, retention and who can access the server.</p>
    </> : <>
      <p>Use this project only for files you own or are authorised to manage. For demonstrations, use synthetic sample documents and avoid real identity, financial or medical information.</p>
      <p>You control which files to upload and share. Anyone who possesses a share link may be able to access it within its configured limits. Expiry and revocation prevent future access, but cannot recall a copy already downloaded.</p>
      <p>Save your Recovery Key and backup codes. Resetting your login password does not replace a forgotten vault passphrase. The Recovery Key is needed for vault recovery.</p>
      <p>The FL risk model is a teaching simulation. Its scores are informational and are not professional, legal, medical or financial advice.</p>
    </>}
    <p><Link to="/signup">Return to signup</Link> · <Link to={privacy ? '/terms' : '/privacy'}>{privacy ? 'Terms of use' : 'Privacy notice'}</Link></p>
  </AuthFrame>;
}
