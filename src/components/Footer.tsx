import { Link } from 'react-router-dom';
import { Phone, Mail, MapPin } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';

export function Footer() {
  const { t } = useLanguage();
  return (
    <footer className="mt-auto bg-[#022B3A] border-t border-white/15 text-slate-100 no-print">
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
            <p className="mt-3 text-sm leading-relaxed text-slate-100/90">
              {t('footer_desc')}
            </p>
          </div>

          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#FDE68A]">{t('footer_corridors')}</h3>
            <ul className="mt-3 space-y-2 text-sm text-slate-100">
              <li><Link to="/?from=Gampola&to=Colombo" className="hover:text-[#FDE68A] transition-colors">Gampola → Colombo</Link></li>
              <li><Link to="/?from=Kandy&to=Colombo" className="hover:text-[#FDE68A] transition-colors">Kandy → Colombo</Link></li>
              <li><Link to="/?from=Colombo&to=Gampola" className="hover:text-[#FDE68A] transition-colors">Colombo → Gampola</Link></li>
              <li><Link to="/?from=Colombo&to=Kandy" className="hover:text-[#FDE68A] transition-colors">Colombo → Kandy</Link></li>
            </ul>
          </div>

          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#FDE68A]">{t('footer_info')}</h3>
            <ul className="mt-3 space-y-2 text-sm text-slate-100">
              <li><Link to="/my-bookings" className="hover:text-[#FDE68A] transition-colors">{t('nav_my_bookings')}</Link></li>
              <li><Link to="/privacy" className="hover:text-[#FDE68A] transition-colors">{t('footer_privacy')}</Link></li>
              <li><Link to="/terms" className="hover:text-[#FDE68A] transition-colors">{t('footer_terms')}</Link></li>
              <li><Link to="/refund-policy" className="hover:text-[#FDE68A] transition-colors">{t('footer_refund')}</Link></li>
              <li><Link to="/auth" className="hover:text-[#FDE68A] transition-colors">{t('footer_account')}</Link></li>
              <li><Link to="/admin" className="hover:text-[#FDE68A] transition-colors">{t('footer_admin')}</Link></li>
            </ul>
          </div>

          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#FDE68A]">{t('footer_support')}</h3>
            <ul className="mt-3 space-y-2.5 text-sm text-slate-100">
              <li className="flex items-center gap-2">
                <Phone className="h-4 w-4 text-[#FDE68A]" />
                <span>+94 11 234 5678 (24/7)</span>
              </li>
              <li className="flex items-center gap-2">
                <Mail className="h-4 w-4 text-[#FDE68A]" />
                <span>support@ransiluexpress.lk</span>
              </li>
              <li className="flex items-start gap-2">
                <MapPin className="h-4 w-4 shrink-0 text-[#FDE68A] mt-0.5" />
                <span>Bastian Mawatha Terminal, Colombo 11</span>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-10 flex flex-col items-center justify-between gap-3 border-t border-white/15 pt-6 text-xs text-slate-200 sm:flex-row">
          <p>© {new Date().getFullYear()} Ransilu Express. All rights reserved.</p>
          <p className="font-semibold text-white">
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
