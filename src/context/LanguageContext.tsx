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
    hero_badge: 'Ransilu Express',
    hero_title_1: 'Your Journey,',
    hero_title_2: 'Your Seat.',
    hero_subtitle: 'Real-time seat selection, instant holds, and verified QR e-tickets across Gampola, Kandy & Colombo.',
    search_from: 'From',
    search_to: 'To',
    search_date: 'Travel Date',
    search_btn: 'Find Buses',
    searching: 'Searching…',
    view_departures: 'View Departures',
    view_buses: 'View Buses',
    no_buses: 'No scheduled buses match this filter',
    no_buses_sub: 'Clear the date or pick another corridor above.',
    show_all_departures: 'Show All Departures',
    load_more: 'Load More Departures',
    popular_routes: 'Popular Sri Lankan Routes',
    popular_routes_sub: 'Quickly view departures on our busiest intercity corridors.',
    view: 'View',
    how_it_works: 'How booking works',
    step1_title: 'Search & Choose Your Bus',
    step1_desc: 'Pick your origin, destination, and date to see live seat counts and departure schedules.',
    step2_title: 'Select Seats & Passenger Gender',
    step2_desc: 'Tap your exact seats on the bus layout, assign Male (♂) or Female (♀), and lock them for 15 minutes.',
    step3_title: 'Confirm & Board',
    step3_desc: 'Receive your unique booking reference (RE-XXXXXX) and printable e-ticket to show at boarding.',
    fleet_title: 'Onboard Fleet Standards',
    fleet_sub: 'Designed for comfortable long-distance & expressway travel.',
    guidelines_title: 'Passenger Guidelines',
    per_seat: 'Per Seat',
    select_seats: 'Select Seats',
    join_waitlist: 'Join Waiting List',
    sold_out: 'Sold Out',
    only_left_prefix: 'Only',
    left_suffix: 'left!',
    seats_left_suffix: 'seats left',
    footer_desc: 'Reliable intercity luxury and express bus reservations across Sri Lanka. Live seat availability, instant holds, and verified e-tickets.',
    footer_corridors: 'Popular Corridors',
    footer_info: 'Passenger Info',
    footer_support: 'Customer Support',
    footer_privacy: 'Privacy Policy',
    footer_terms: 'Terms & Conditions',
    footer_refund: 'Refund Policy',
    footer_account: 'Customer Account',
    footer_admin: 'Operator Admin Portal',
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
    hero_badge: 'Ransilu Express',
    hero_title_1: 'ඔබේ ගමන,',
    hero_title_2: 'ඔබේ ආසනය.',
    hero_subtitle: 'ගම්පොළ, මහනුවර සහ කොළඹ අතර සජීවී ආසන තෝරාගැනීම සහ QR විද්‍යුත් ටිකට්පත්.',
    search_from: 'සිට',
    search_to: 'දක්වා',
    search_date: 'දිනය',
    search_btn: 'බස් සොයන්න',
    searching: 'සොයමින්…',
    view_departures: 'පිටත්වීම් බලන්න',
    view_buses: 'බස් බලන්න',
    no_buses: 'මෙම පෙරහනට ගැළපෙන බස් නොමැත',
    no_buses_sub: 'දිනය ඉවත් කරන්න හෝ වෙනත් මාර්ගයක් තෝරන්න.',
    show_all_departures: 'සියලුම පිටත්වීම් පෙන්වන්න',
    load_more: 'තවත් පිටත්වීම්',
    popular_routes: 'ජනප්‍රිය ශ්‍රී ලාංකික මාර්ග',
    popular_routes_sub: 'අපගේ ප්‍රධාන නගරාන්තර මාර්ගවල පිටත්වීම් ඉක්මනින් බලන්න.',
    view: 'බලන්න',
    how_it_works: 'වෙන්කිරීම් සිදු කරන ආකාරය',
    step1_title: 'බස් රථය සොයා තෝරන්න',
    step1_desc: 'සජීවී ආසන ගණන සහ වේලාවන් බැලීමට ඔබේ ආරම්භය, ගමනාන්තය සහ දිනය තෝරන්න.',
    step2_title: 'ආසන සහ ස්ත්‍රී/පුරුෂ භාවය තෝරන්න',
    step2_desc: 'බස් සැලැස්මෙන් ඔබේ ආසන තෝරා මිනිත්තු 15ක් සඳහා වෙන්කරගන්න.',
    step3_title: 'තහවුරු කර ගමන් කරන්න',
    step3_desc: 'ඔබේ RE-XXXXXX වෙන්කිරීමේ අංකය සහ QR ටිකට්පත ලබාගන්න.',
    fleet_title: 'බස් රථයේ පහසුකම්',
    fleet_sub: 'සුවපහසු දිගු දුර ගමන් සඳහා නිර්මාණය කර ඇත.',
    guidelines_title: 'මගී මාර්ගෝපදේශ',
    per_seat: 'ආසනයකට',
    select_seats: 'ආසන තෝරන්න',
    join_waitlist: 'පොරොත්තු ලැයිස්තුවට',
    sold_out: 'ආසන අවසන්',
    only_left_prefix: 'තවත්',
    left_suffix: 'පමණයි!',
    seats_left_suffix: 'ආසන ඉතිරියි',
    footer_desc: 'ශ්‍රී ලංකාව පුරා විශ්වාසනීය අන්තර්-නගර සුඛෝපභෝගී බස් ආසන වෙන්කිරීම්.',
    footer_corridors: 'ප්‍රධාන මාර්ග',
    footer_info: 'මගී තොරතුරු',
    footer_support: 'පාරිභෝගික සේවය',
    footer_privacy: 'රහස්‍යතා ප්‍රතිපත්තිය',
    footer_terms: 'නියමයන් සහ කොන්දේසි',
    footer_refund: 'මුදල් ආපසු ගෙවීමේ ප්‍රතිපත්තිය',
    footer_account: 'පාරිභෝගික ගිණුම',
    footer_admin: 'පාලන පුවරුව',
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
    hero_badge: 'Ransilu Express',
    hero_title_1: 'உங்கள் பயணம்,',
    hero_title_2: 'உங்கள் இருக்கை.',
    hero_subtitle: 'கம்பளை, கண்டி மற்றும் கொழும்பு இடையே நேரடி இருக்கை தேர்வு மற்றும் QR மின்-டிக்கெட்.',
    search_from: 'இருந்து',
    search_to: 'வரை',
    search_date: 'தேதி',
    search_btn: 'பேருந்து தேடுக',
    searching: 'தேடுகிறது…',
    view_departures: 'புறப்பாடுகளைக் காண்க',
    view_buses: 'பேருந்துகளைக் காண்க',
    no_buses: 'இந்தத் தேடலுக்குப் பொருந்தும் பேருந்துகள் இல்லை',
    no_buses_sub: 'தேதியை நீக்கவும் அல்லது வேறு வழித்தடத்தைத் தேர்ந்தெடுக்கவும்.',
    show_all_departures: 'அனைத்துப் புறப்பாடுகளும்',
    load_more: 'மேலும் காண்க',
    popular_routes: 'பிரபலமான இலங்கை வழித்தடங்கள்',
    popular_routes_sub: 'எங்கள் முக்கிய நகரங்களுக்கிடையிலான வழித்தடங்களை விரைவாகக் காண்க.',
    view: 'காண்க',
    how_it_works: 'முன்பதிவு செய்யும் முறை',
    step1_title: 'பேருந்தைத் தேர்ந்தெடுக்கவும்',
    step1_desc: 'நேரடி இருக்கை எண்ணிக்கை மற்றும் நேரங்களைக் காண உங்கள் வழித்தடம் மற்றும் தேதியைத் தேர்ந்தெடுக்கவும்.',
    step2_title: 'இருக்கை மற்றும் பாலினம் தேர்வு',
    step2_desc: 'இருக்கைகளைத் தேர்ந்தெடுத்து 15 நிமிடங்களுக்குப் பாதுகாப்பாக முன்பதிவு செய்யுங்கள்.',
    step3_title: 'உறுதிசெய்து பயணம் செய்க',
    step3_desc: 'உங்கள் RE-XXXXXX முன்பதிவு எண்ணையும் QR டிக்கெட்டையும் பெறுங்கள்.',
    fleet_title: 'பேருந்து வசதிகள்',
    fleet_sub: 'வசதியான நீண்ட தூரப் பயணத்திற்காக வடிவமைக்கப்பட்டது.',
    guidelines_title: 'பயணி வழிகாட்டுதல்கள்',
    per_seat: 'ஒரு இருக்கைக்கு',
    select_seats: 'இருக்கை தேர்வு',
    join_waitlist: 'காத்திருப்பு பட்டியல்',
    sold_out: 'முழுமை',
    only_left_prefix: 'இன்னும்',
    left_suffix: 'மட்டுமே!',
    seats_left_suffix: 'இருக்கைகள் உள்ளன',
    footer_desc: 'இலங்கை முழுவதும் நம்பகமான சொகுசு மற்றும் விரைவுப் பேருந்து இருக்கை முன்பதிவு.',
    footer_corridors: 'முக்கிய வழித்தடங்கள்',
    footer_info: 'பயணித் தகவல்',
    footer_support: 'வாடிக்கையாளர் சேவை',
    footer_privacy: 'தனியுரிமைக் கொள்கை',
    footer_terms: 'விதிமுறைகள் & நிபந்தனைகள்',
    footer_refund: 'பணம் திரும்பப் பெறும் கொள்கை',
    footer_account: 'வாடிக்கையாளர் கணக்கு',
    footer_admin: 'நிர்வாகப் பக்கம்',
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
