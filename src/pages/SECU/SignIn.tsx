import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import Copyright from '../../components/layout/Copyright';
import { useAuth } from '../../context/AuthContext';

// Same logo and size as the sidebar (cropped image, 102px tall); the template caps .login-logo at 150px wide
const loginLogoBox: React.CSSProperties = { maxWidth: 'none', textAlign: 'center' };
const loginLogoImg: React.CSSProperties = { height: 102, width: 'auto', maxWidth: '100%', objectFit: 'contain' };

const SignIn: React.FC = () => {
  const { t } = useTranslation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);
  // signed out because an admin froze the account (see services/api.ts)
  const [error, setError] = useState(() =>
    new URLSearchParams(window.location.search).get('restricted') ? 'Your account has been restricted by the administration.' : '');
  const [loading, setLoading] = useState(false);
  const { login } = useAuth();
  const navigate = useNavigate();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!email || !password) {
      setError(t('auth.please_enter_email_password'));
      return;
    }
    setLoading(true);
    try {
      await login(email, password);
      navigate('/');
    } catch (err: any) {
      setError(err.response?.data?.message || t('auth.login_failed'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="main-wrapper">
      <div className="account-content">
        <div className="row login-wrapper m-0">
          <div className="col-lg-6 p-0">
            <div className="login-content">
              <form onSubmit={handleSubmit}>
                <div className="login-userset">
                  <div className="login-logo logo-normal" style={loginLogoBox}>
                    <img src="/assets/img/newlogo-sidebar.png" alt="Logo" style={loginLogoImg} />
                  </div>
                  <Link to="/" className="login-logo logo-white" style={loginLogoBox}>
                    <img src="/assets/img/newlogo-sidebar.png" alt="Logo" style={loginLogoImg} />
                  </Link>
                  <div className="login-userheading">
                    <h3>{t('auth.sign_in')}</h3>
                    <h4>{t('auth.access_panel_desc')}</h4>
                  </div>
                  {error && (
                    <div className="alert alert-danger alert-dismissible fade show" role="alert">
                      {error}
                      <button type="button" className="btn-close" onClick={() => setError('')}></button>
                    </div>
                  )}
                  <div className="mb-3">
                    <label className="form-label">{t('auth.email_address')}</label>
                    <div className="input-group">
                      <input
                        type="text"
                        className="form-control border-end-0"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                      />
                      <span className="input-group-text border-start-0">
                        <i className="ti ti-mail"></i>
                      </span>
                    </div>
                  </div>
                  <div className="mb-3">
                    <label className="form-label">{t('auth.password')}</label>
                    <div className="pass-group">
                      <input
                        type={showPassword ? 'text' : 'password'}
                        className="pass-input form-control"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                      />
                      <span
                        className={`ti toggle-password ${showPassword ? 'ti-eye' : 'ti-eye-off'} text-gray-9`}
                        onClick={() => setShowPassword(!showPassword)}
                        style={{ cursor: 'pointer' }}
                      ></span>
                    </div>
                  </div>
                  <div className="form-login authentication-check">
                    <div className="row">
                      <div className="col-6">
                        <div className="custom-control custom-checkbox">
                          <label className="checkboxs ps-4 mb-0 pb-0 line-height-1">
                            <input
                              type="checkbox"
                              checked={rememberMe}
                              onChange={(e) => setRememberMe(e.target.checked)}
                            />
                            <span className="checkmarks"></span>{t('auth.remember_me')}
                          </label>
                        </div>
                      </div>
                      <div className="col-6 text-end">
                        <Link className="forgot-link" to="/forgot-password">{t('auth.forgot_password_q')}</Link>
                      </div>
                    </div>
                  </div>
                  <div className="form-login">
                    <button type="submit" className="btn btn-login" disabled={loading}>
                      {loading ? t('auth.signing_in') : t('auth.sign_in')}
                    </button>
                  </div>
                  <div className="signinform">
                    <h4>{t('auth.new_on_platform')}<Link to="/register" className="hover-a"> {t('auth.create_account')}</Link></h4>
                  </div>
                  <div className="form-setlogin or-text">
                    <h4>{t('auth.or')}</h4>
                  </div>
                  <div className="form-sociallink">
                    <div className="d-flex align-items-center justify-content-center flex-wrap">
                      <div className="text-center me-2 flex-fill">
                        <a href="javascript:void(0);" className="br-10 p-2 btn btn-info d-flex align-items-center justify-content-center">
                          <img className="img-fluid m-1" src="/assets/img/icons/facebook-logo.svg" alt="Facebook" />
                        </a>
                      </div>
                      <div className="text-center me-2 flex-fill">
                        <a href="javascript:void(0);" className="btn btn-white br-10 p-2 border d-flex align-items-center justify-content-center">
                          <img className="img-fluid m-1" src="/assets/img/icons/google-logo.svg" alt="Google" />
                        </a>
                      </div>
                      <div className="text-center flex-fill">
                        <a href="javascript:void(0);" className="bg-dark br-10 p-2 btn btn-dark d-flex align-items-center justify-content-center">
                          <img className="img-fluid m-1" src="/assets/img/icons/apple-logo.svg" alt="Apple" />
                        </a>
                      </div>
                    </div>
                    <div className="my-4 d-flex justify-content-center align-items-center copyright-text">
                      <Copyright />
                    </div>
                  </div>
                </div>
              </form>
            </div>
          </div>
          <div className="col-lg-6 p-0">
            <div className="login-img">
              <img src="/assets/img/authentication/authentication-01.svg" alt="img" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default SignIn;

