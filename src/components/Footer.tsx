import { Link } from 'react-router-dom';
import { Phone, Mail, MapPin } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';

export function Footer() {
  const { t } = useLanguage();
  return (
    <footer className="mt-auto liquid-glass-dark text-[#bdc3c7] no-print">
      <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
        <div className="grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <div className="inline-flex items-center rounded-xl bg-white px-3 py-1.5 shadow-sm">
              <img
                src={`${import.meta.env.BASE_URL}images/ransilu-logo.webp`}
                alt="Ransilu Express"
                className="h-8 w-auto object-contain"
              />
            </div>
            <p className="mt-3 text-sm leading-relaxed text-slate-300">
              {t('footer_desc')}
            </p>
          </div>

          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[#FBBF24]">{t('footer_corridors')}</h3>
            <ul className="mt-3 space-y-2 text-sm text-slate-300">
              <li><Link to="/?from=Gampola&to=Colombo" className="hover:text-white">Gampola → Colombo</Link></li>
              <li><Link to="/?from=Kandy&to=Colombo" className="hover:text-white">Kandy → Colombo</Link></li>
              <li><Link to="/?from=Colombo&to=Gampola" className="hover:text-white">Colombo → Gampola</Link></li>
              <li><Link to="/?from=Colombo&to=Kandy" className="hover:text-white">Colombo → Kandy</Link></li>
            </ul>
          </div>

          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[#FBBF24]">{t('footer_info')}</h3>
            <ul className="mt-3 space-y-2 text-sm text-slate-300">
              <li><Link to="/my-bookings" className="hover:text-white">{t('nav_my_bookings')}</Link></li>
              <li><Link to="/privacy" className="hover:text-white">{t('footer_privacy')}</Link></li>
              <li><Link to="/terms" className="hover:text-white">{t('footer_terms')}</Link></li>
              <li><Link to="/refund-policy" className="hover:text-white">{t('footer_refund')}</Link></li>
              <li><Link to="/auth" className="hover:text-white">{t('footer_account')}</Link></li>
              <li><Link to="/admin" className="hover:text-white">{t('footer_admin')}</Link></li>
            </ul>
          </div>

          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[#FBBF24]">{t('footer_support')}</h3>
            <ul className="mt-3 space-y-2.5 text-sm text-slate-300">
              <li className="flex items-center gap-2">
                <Phone className="h-4 w-4 text-[#FBBF24]" />
                <span>+94 11 234 5678 (24/7)</span>
              </li>
              <li className="flex items-center gap-2">
                <Mail className="h-4 w-4 text-[#FBBF24]" />
                <span>support@ransiluexpress.lk</span>
              </li>
              <li className="flex items-start gap-2">
                <MapPin className="h-4 w-4 shrink-0 text-[#FBBF24] mt-0.5" />
                <span>Bastian Mawatha Terminal, Colombo 11</span>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-10 flex flex-col items-center justify-between gap-3 border-t border-white/15 pt-6 text-xs text-slate-400 sm:flex-row">
          <p>© {new Date().getFullYear()} Ransilu Express. All rights reserved.</p>
          <p className="font-semibold text-slate-300">
            Software by <span className="text-[#FDE68A]">Fortexa</span> -{' '}
            <a href="tel:0779560026" className="hover:text-white underline-offset-2 hover:underline">
              0779560026
            </a>
          </p>
          <p>Prices in Sri Lankan Rupees (LKR) · Server-verified reservations</p>
        </div>
      </div>
    </footer>
  );
}
