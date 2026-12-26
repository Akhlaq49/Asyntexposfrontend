import React from 'react';
import { BRAND } from '../../config/brand';

/** Coloured footer band on reports: address | WhatsApp number (white icons on the brand colour) */
export const REPORT_FOOTER = {
  pinIcon: '/assets/img/report-footer-pin.png',
  whatsappIcon: '/assets/img/report-footer-whatsapp.png',
  addressLines: BRAND.addressLines,
  whatsapp: BRAND.phone,
  color: BRAND.color,
};

interface LetterheadLogosProps {
  /** Height of the name block in px */
  height?: number;
  /** Optional content under the shop's name (address, document title, ...) */
  children?: React.ReactNode;
  style?: React.CSSProperties;
}

/**
 * The shop's name at the top of a printable document, where the logos used to be.
 * Inline styles only, so the header survives print popups (document.write) and
 * html2canvas PDF captures, which don't load the app's stylesheets.
 */
const LetterheadLogos: React.FC<LetterheadLogosProps> = ({ height = 100, children, style }) => (
  <div style={{ textAlign: 'center', width: '100%', minHeight: height * 0.6, ...style }}>
    <div style={{ fontSize: Math.round(height * 0.32), fontWeight: 800, letterSpacing: 0.5, color: BRAND.color, lineHeight: 1.15 }}>{BRAND.name}</div>
    {children}
  </div>
);

export default LetterheadLogos;
