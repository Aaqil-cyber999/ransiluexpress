import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

export type Lang = 'en' | 'si' | 'ta';

const STORAGE_KEY = 'ransilu_lang';

const DICT: Record<Lang, Record<string, string>> = {
  en: {
    nav_book: 'Book Seats',
    nav_departures: 'Departures',
    nav_my_bookings: 'My Bookings',
    nav_help: 'Help',
    nav_signin: 'Sign In',
    nav_admin: 'Admin',
    nav_signout: 'Sign Out',
    hero_badge: 'Official Intercity Booking · Sri Lanka',
    hero_title_1: 'Your Journey,',
    hero_title_2: 'Your Seat.',
    hero_subtitle: 'Real-time seat selection, instant holds, and verified QR e-tickets across Gampola, Kandy & Colombo.',
    search_from: 'From',
    search_to: 'To',
    search_date: 'Travel Date',
    search_btn: 'Find Buses',
    share_whatsapp: 'Share',
    back: 'Back',
    download_ticket: 'Download Ticket',
    print_ticket: 'Print Ticket',
  },
  si: {
    nav_book: 'ආසන වෙන්කරන්න',
    nav_departures: 'පිටත්වීම්',
    nav_my_bookings: 'මගේ වෙන්කිරීම්',
    nav_help: 'උදව්',
    nav_signin: 'පිවිසෙන්න',
    nav_admin: 'පාලනය',
    nav_signout: 'ඉවත්වන්න',
    hero_badge: 'නිල අන්තර්-නගර බස් වෙන්කිරීම් · ශ්‍රී ලංකාව',
    hero_title_1: 'ඔබේ ගමන,',
    hero_title_2: 'ඔබේ ආසනය.',
    hero_subtitle: 'ගම්පොළ, මහනුවර සහ කොළඹ අතර සජීවී ආසන තෝරාගැනීම සහ QR විද්‍යුත් ටිකට්පත්.',
    search_from: 'සිට',
    search_to: 'දක්වා',
    search_date: 'දිනය',
    search_btn: 'බස් සොයන්න',
    share_whatsapp: 'බෙදාගන්න',
    back: 'ආපසු',
    download_ticket: 'ටිකට්පත බාගන්න',
    print_ticket: 'මුද්‍රණය',
  },
  ta: {
    nav_book: 'இருக்கை பதிவு',
    nav_departures: 'புறப்பாடுகள்',
    nav_my_bookings: 'எனது பதிவுகள்',
    nav_help: 'உதவி',
    nav_signin: 'உள்நுழைய',
    nav_admin: 'நிர்வாகம்',
    nav_signout: 'வெளியேறு',
    hero_badge: 'அதிகாரப்பூர்வ பேருந்து முன்பதிவு · இலங்கை',
    hero_title_1: 'உங்கள் பயணம்,',
    hero_title_2: 'உங்கள் இருக்கை.',
    hero_subtitle: 'கம்பளை, கண்டி மற்றும் கொழும்பு இடையே நேரடி இருக்கை தேர்வு மற்றும் QR மின்-டிக்கெட்.',
    search_from: 'இருந்து',
    search_to: 'வரை',
    search_date: 'தேதி',
    search_btn: 'பேருந்து தேடுக',
    share_whatsapp: 'பகிர்',
    back: 'பின்',
    download_ticket: 'டிக்கெட் பதிவிறக்கு',
    print_ticket: 'அச்சிடு',
  },
};

interface LanguageContextValue {
  lang: Lang;
  setLang: (lang: Lang) => void;
  t: (key: string) => string;
}

const LanguageContext = createContext<LanguageContextValue>({
  lang: 'en',
  setLang: () => {},
  t: (key) => DICT.en[key] || key,
});

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved === 'si' || saved === 'ta' || saved === 'en') return saved;
    } catch {
      // ignore storage errors
    }
    return 'en';
  });

  const setLang = (next: Lang) => {
    setLangState(next);
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // ignore storage errors
    }
  };

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const t = (key: string) => DICT[lang][key] || DICT.en[key] || key;

  return (
    <LanguageContext.Provider value={{ lang, setLang, t }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  return useContext(LanguageContext);
}
