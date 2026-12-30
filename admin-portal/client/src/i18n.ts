export type Lang = "ur" | "en" | "sd";
export const LANGS: { code: Lang; label: string }[] = [
  { code: "ur", label: "اردو" },
  { code: "en", label: "English" },
  { code: "sd", label: "سنڌي" },
];

export interface Dict {
  title: string; subtitle: string; addRequest: string; addDonor: string;
  demoBanner: string; demoRemove: string; demo: string;
  loading: string; retry: string; loadFailed: string;
  emptyTitle: string; emptyBody: string; loadDemo: string; loadingDemo: string;
  step: string; summary: string; attention: string; attentionSub: string;
  recentActivity: string; noActivity: string; noPending: string;
  activeRequests: string; deliveryPackages: string; deliveredPackages: string;
  totalDonors: string; donorPackages: string; donorsWaiting: string;
  cashPledge: string; packageRule: string;
  searchPlaceholder: string; allAreas: string; allStatuses: string;
  noRequestsFilter: string; noDonorsFilter: string;
  people: string; pkg: string; rationArea: string; neededMost: string;
  dashboard: string; requests: string; donors: string;
  latestRequests: string; latestDonations: string; viewAll: string;
  status: Record<string, string>; statusNext: Record<string, string>;
  donorStatus: Record<string, string>;
  urgent: string; veryUrgent: string;
  flowNote: string; token: string; mobile: string; cnicMasked: string;
  areaLocation: string; address: string; family: string; packages: string;
  packagesRule: string; requestDate: string; note: string; rejectReason: string;
  callDoneBtn: string; visitBtn: string; verifyBtn: string; deliverBtn: string;
  reopenBtn: string; rejectBtn: string;
  rejectReasonLabel: string; rejectPlaceholder: string; confirmReject: string; back: string;
  teamNote: string; teamNotePlaceholder: string; save: string; history: string; noHistory: string;
  deleteRequest: string; deleteDonor: string; confirmDelete: string; yesDelete: string; no: string;
  donationCode: string; donationType: string; rationPackages: string; cash: string; rationCash: string;
  amount: string; date: string; donorSlipNote: string;
  contactedBtn: string; collectedBtn: string; thankedBtn: string;
  newRequestTitle: string; newDonorTitle: string;
  familyName: string; familyNamePh: string; mobileReq: string; cnicSaveMasked: string;
  areaReq: string; familySize: string; fullAddress: string; addressPh: string;
  urgency: string; normal: string; notePh: string; saveRequest: string; saving: string;
  donorName: string; donorNamePh: string; donorMobile: string; rationForArea: string;
  donorNotePh: string; saveDonor: string;
  msgDemoLoaded: string; msgDemoRemoved: string; msgNoteSaved: string;
  msgRequestDeleted: string; msgDonorDeleted: string;
  msgRequestCreated: (token: string) => string;
  msgDonorCreated: (name: string, code: string) => string;
  agoNow: string; agoMin: (n: number) => string; agoHours: (n: number) => string;
  agoYesterday: string; agoDays: (n: number) => string;
  actRequestCreated: (token: string, area: string) => string;
  actDonorAdded: (name: string, code: string, area: string) => string;
  close: string; searchLabel: string; areaFilterLabel: string; statusFilterLabel: string;
  themeDark: string; themeLight: string;
  loginTitle: string; loginSub: string; setupTitle: string; setupSub: string;
  email: string; password: string; confirmPassword: string;
  showPassword: string; hidePassword: string;
  loginBtn: string; loggingIn: string; createAccountBtn: string; logout: string;
  passwordTooShort: string; passwordMismatch: string; emailInvalid: string;
}

const en: Dict = {
  title: "Safar Saathi — Admin Portal",
  subtitle: "Ration requests, verification and donors register — Karachi",
  addRequest: "Add request", addDonor: "Add donor",
  demoBanner: "This is demo data — sample requests/donors so you can try the portal. Real client submissions appear here separately, without the Demo label.",
  demoRemove: "Remove demo data", demo: "Demo",
  loading: "Loading…", retry: "Try again", loadFailed: "Data could not be loaded.",
  emptyTitle: "No requests yet",
  emptyBody: "The portal is empty. Add the first request or donor above, or load demo data to try the full flow (call → visit → delivery/reject).",
  loadDemo: "Load demo data", loadingDemo: "Loading…",
  step: "STEP", summary: "Summary", attention: "Needs attention", attentionSub: "Oldest pending first",
  recentActivity: "Recent activity", noActivity: "No activity yet.", noPending: "Nothing pending — everything is complete. 🎉",
  activeRequests: "Active requests", deliveryPackages: "Packages to deliver", deliveredPackages: "Packages delivered",
  totalDonors: "Total donors", donorPackages: "Donor packages (pledged)", donorsWaiting: "Donors — contact pending",
  cashPledge: "Cash pledged by donors:", packageRule: "1 ration package per 4 people — packages are calculated this way.",
  searchPlaceholder: "Search name, token, donation code, mobile or area…",
  allAreas: "All areas", allStatuses: "All statuses",
  noRequestsFilter: "No requests match this filter.", noDonorsFilter: "No donors match this filter.",
  people: "people", pkg: "pkg", rationArea: "Ration area", neededMost: "Where it is needed most",
  dashboard: "Dashboard", requests: "Requests", donors: "Donations / Donors",
  latestRequests: "Latest requests", latestDonations: "Latest donations", viewAll: "View all",
  status: { new: "New — call pending", called: "Call done", visit_pending: "Visit verification pending", verified: "Verified — delivery pending", delivered: "Delivered", rejected: "Rejected", cancelled: "Cancelled" },
  statusNext: { new: "Make the call", called: "Arrange visit", visit_pending: "Decide after visit", verified: "Deliver", delivered: "Complete", rejected: "Closed", cancelled: "Closed" },
  donorStatus: { new: "New — contact pending", contacted: "Contacted", collected: "Collected", thanked: "Thank-you sent" },
  urgent: "Urgent", veryUrgent: "Very urgent",
  flowNote: "First a phone call, then the team's home visit — if verified, delivery; otherwise reject. No rider.",
  token: "Token", mobile: "Mobile", cnicMasked: "CNIC", areaLocation: "Area / Location",
  address: "Address", family: "Family", packages: "Packages", packagesRule: "1 per 4 people",
  requestDate: "Request date", note: "Note", rejectReason: "Reject reason",
  callDoneBtn: "Phone Call", visitBtn: "Home visit arranged — verification pending",
  verifyBtn: "Visit verified", deliverBtn: "Ration delivered",
  reopenBtn: "Reopen (back to call pending)", rejectBtn: "Reject",
  rejectReasonLabel: "Reason for rejecting (required)",
  rejectPlaceholder: "e.g. need not proven on visit / number switched off…",
  confirmReject: "Confirm reject", back: "Back",
  teamNote: "Add a team note", teamNotePlaceholder: "Write call/visit details…", save: "Save",
  history: "History", noHistory: "No history yet.",
  deleteRequest: "Delete this request", deleteDonor: "Delete this donor",
  confirmDelete: "Really delete?", yesDelete: "Yes, delete", no: "No",
  donationCode: "Donation code (on slip)", donationType: "Donation type",
  rationPackages: "Ration packages", cash: "Cash", rationCash: "Ration + Cash",
  amount: "Amount", date: "Date",
  donorSlipNote: "The donor gets a slip with name, mobile, QR code and this donation code — the team can match the slip by this code. After donating, the team contacts the donor by mobile; no CNIC or address is taken.",
  contactedBtn: "Team has contacted the donor", collectedBtn: "Donation collected", thankedBtn: "Thank-you sent",
  newRequestTitle: "New ration request (admin entry)", newDonorTitle: "New donor (admin entry) — team will contact them",
  familyName: "Family / head's name *", familyNamePh: "e.g. Fatima Bibi",
  mobileReq: "Mobile number *", cnicSaveMasked: "CNIC (saved masked)",
  areaReq: "Area / Location *", familySize: "Family size (people) *",
  fullAddress: "Full address", addressPh: "House, street, neighbourhood…",
  urgency: "Urgency", normal: "Normal", notePh: "Details of their situation…",
  saveRequest: "Save request — token will be created", saving: "Saving…",
  donorName: "Donor name (optional — blank means Anonymous)", donorNamePh: "e.g. Ahmed Raza",
  donorMobile: "Mobile number * (team will contact on this)", rationForArea: "Ration is for which area",
  donorNotePh: "Anything special…", saveDonor: "Save donor",
  msgDemoLoaded: "Demo data loaded.", msgDemoRemoved: "Demo data removed.", msgNoteSaved: "Note saved.",
  msgRequestDeleted: "Request deleted.", msgDonorDeleted: "Donor deleted.",
  msgRequestCreated: (t) => `Request ${t} created — call is now pending.`,
  msgDonorCreated: (n, c) => `Donor ${n} added — donation code ${c}, team will contact them.`,
  agoNow: "just now", agoMin: (n) => `${n} min ago`, agoHours: (n) => `${n} hours ago`,
  agoYesterday: "yesterday", agoDays: (n) => `${n} days ago`,
  actRequestCreated: (token, area) => `Request ${token} created (${area}).`,
  actDonorAdded: (name, code, area) => `Donor ${name} (${code}) added (ration area: ${area}). Team will contact them.`,
  close: "Close", searchLabel: "Search by name, token, donation code, mobile or area",
  areaFilterLabel: "Filter by area", statusFilterLabel: "Filter by status",
  themeDark: "Dark mode", themeLight: "Light mode",
  loginTitle: "Admin login", loginSub: "Enter your email and password to open the dashboard.",
  setupTitle: "Create your admin account", setupSub: "First time here — set the email and password you will use to log in to this portal. Password: at least 10 characters with letters and numbers. Keep it safe; it cannot be shown again.",
  email: "Email", password: "Password", confirmPassword: "Confirm password",
  showPassword: "Show password", hidePassword: "Hide password",
  loginBtn: "Log in", loggingIn: "Please wait…", createAccountBtn: "Create account & open portal", logout: "Log out",
  passwordTooShort: "Password must be at least 10 characters, with both letters and numbers.",
  passwordMismatch: "Both passwords do not match.",
  emailInvalid: "Enter a valid email address.",
};

const ur: Dict = {
  title: "سفر ساتھی — ایڈمن پورٹل",
  subtitle: "راشن درخواستوں، تصدیق اور عطیہ دہندگان کا دفتر — کراچی",
  addRequest: "درخواست شامل کریں", addDonor: "عطیہ دہندہ شامل کریں",
  demoBanner: "یہ ڈیمو ڈیٹا ہے — نمونہ درخواستیں/عطیہ دہندگان تاکہ پورٹل آزمایا جا سکے۔ اصل کلائنٹ درخواستیں یہاں الگ نظر آتی ہیں، ڈیمو لیبل کے بغیر۔",
  demoRemove: "ڈیمو ڈیٹا ہٹائیں", demo: "ڈیمو",
  loading: "لوڈ ہو رہا ہے…", retry: "دوبارہ کوشش کریں", loadFailed: "ڈیٹا لوڈ نہیں ہوا۔",
  emptyTitle: "ابھی کوئی درخواست نہیں",
  emptyBody: "پورٹل خالی ہے۔ اوپر سے پہلی درخواست یا عطیہ دہندہ شامل کریں، یا ڈیمو ڈیٹا لوڈ کر کے پورا عمل (کال ← وزٹ ← ڈیلیوری/مسترد) آزمائیں۔",
  loadDemo: "ڈیمو ڈیٹا لوڈ کریں", loadingDemo: "لوڈ ہو رہا ہے…",
  step: "مرحلہ", summary: "خلاصہ", attention: "توجہ درکار", attentionSub: "سب سے پرانی زیرِ التوا پہلے",
  recentActivity: "حالیہ سرگرمی", noActivity: "ابھی کوئی سرگرمی نہیں۔", noPending: "کوئی کام زیرِ التوا نہیں — سب مکمل ہے۔ 🎉",
  activeRequests: "فعال درخواستیں", deliveryPackages: "ڈیلیوری کے لیے پیکجز", deliveredPackages: "ڈیلیور ہو چکے پیکجز",
  totalDonors: "کل عطیہ دہندگان", donorPackages: "عطیہ دہندگان کے پیکجز (وعدہ شدہ)", donorsWaiting: "عطیہ دہندگان — رابطہ باقی",
  cashPledge: "عطیہ دہندگان کی نقد رقم:", packageRule: "ہر ۴ افراد پر ۱ راشن پیکج — پیکجز اسی حساب سے بنتے ہیں۔",
  searchPlaceholder: "نام، ٹوکن، ڈونیشن کوڈ، موبائل یا علاقہ تلاش کریں…",
  allAreas: "تمام علاقے", allStatuses: "تمام حالتیں",
  noRequestsFilter: "اس فلٹر میں کوئی درخواست نہیں ملی۔", noDonorsFilter: "اس فلٹر میں کوئی عطیہ دہندہ نہیں ملا۔",
  people: "افراد", pkg: "پیکج", rationArea: "راشن کا علاقہ", neededMost: "جہاں سب سے زیادہ ضرورت ہو",
  dashboard: "ڈیش بورڈ", requests: "درخواستیں", donors: "عطیات / عطیہ دہندگان",
  latestRequests: "تازہ درخواستیں", latestDonations: "تازہ عطیات", viewAll: "سب دیکھیں",
  status: { new: "نئی درخواست — کال باقی", called: "کال ہو گئی", visit_pending: "گھر وزٹ تصدیق باقی", verified: "تصدیق شدہ — ڈیلیوری باقی", delivered: "راشن مل گیا", rejected: "مسترد", cancelled: "منسوخ" },
  statusNext: { new: "کال کریں", called: "وزٹ طے کریں", visit_pending: "وزٹ کے بعد فیصلہ", verified: "ڈیلیوری کریں", delivered: "مکمل", rejected: "بند", cancelled: "بند" },
  donorStatus: { new: "نیا — رابطہ باقی", contacted: "رابطہ ہو گیا", collected: "وصول ہو گیا", thanked: "شکریہ بھیج دیا" },
  urgent: "فوری", veryUrgent: "بہت فوری",
  flowNote: "پہلے فون کال، پھر ٹیم کا گھر وزٹ — تصدیق ہو تو ڈیلیوری، ورنہ مسترد۔ کوئی رائیڈر نہیں۔",
  token: "ٹوکن", mobile: "موبائل", cnicMasked: "شناختی کارڈ نمبر", areaLocation: "علاقہ / لوکیشن",
  address: "پتہ", family: "خاندان", packages: "پیکجز", packagesRule: "ہر ۴ افراد پر ۱",
  requestDate: "درخواست کی تاریخ", note: "نوٹ", rejectReason: "مسترد کرنے کی وجہ",
  callDoneBtn: "فون کال", visitBtn: "گھر وزٹ طے ہے — تصدیق باقی",
  verifyBtn: "وزٹ تصدیق ہو گئی", deliverBtn: "راشن ڈیلیور ہو گیا",
  reopenBtn: "دوبارہ کھولیں (کال باقی)", rejectBtn: "مسترد کریں",
  rejectReasonLabel: "مسترد کرنے کی وجہ (ضروری ہے)",
  rejectPlaceholder: "مثلاً: وزٹ میں ضرورت ثابت نہیں ہوئی / نمبر بند ہے…",
  confirmReject: "مسترد کی تصدیق کریں", back: "واپس",
  teamNote: "ٹیم نوٹ شامل کریں", teamNotePlaceholder: "کال/وزٹ کی تفصیل لکھیں…", save: "محفوظ کریں",
  history: "تاریخچہ", noHistory: "ابھی تاریخچہ نہیں۔",
  deleteRequest: "یہ درخواست حذف کریں", deleteDonor: "یہ عطیہ دہندہ حذف کریں",
  confirmDelete: "پکا حذف کریں؟", yesDelete: "ہاں، حذف کریں", no: "نہیں",
  donationCode: "ڈونیشن کوڈ (سلپ پر)", donationType: "عطیے کی قسم",
  rationPackages: "راشن پیکجز", cash: "نقد", rationCash: "راشن + نقد",
  amount: "رقم", date: "تاریخ",
  donorSlipNote: "عطیہ دہندے کو سلپ ملتی ہے جس پر نام، موبائل، QR کوڈ اور یہی ڈونیشن کوڈ ہوتا ہے — ٹیم سلپ کو اس کوڈ سے ملا سکتی ہے۔ عطیے کے بعد ٹیم موبائل پر رابطہ کرے گی؛ شناختی کارڈ یا پتہ نہیں لیا جاتا۔",
  contactedBtn: "ٹیم نے رابطہ کر لیا", collectedBtn: "عطیہ وصول ہو گیا", thankedBtn: "شکریہ بھیج دیا",
  newRequestTitle: "نئی راشن درخواست (ایڈمن اندراج)", newDonorTitle: "نیا عطیہ دہندہ (ایڈمن اندراج) — ٹیم رابطہ کرے گی",
  familyName: "خاندان / سربراہ کا نام *", familyNamePh: "مثلاً: فاطمہ بی بی",
  mobileReq: "موبائل نمبر *", cnicSaveMasked: "شناختی کارڈ (چھپا کر محفوظ ہوگا)",
  areaReq: "علاقہ / لوکیشن *", familySize: "خاندان کے افراد *",
  fullAddress: "پورا پتہ", addressPh: "گھر، گلی، محلہ…",
  urgency: "فوریت", normal: "عام", notePh: "حالات کی تفصیل…",
  saveRequest: "درخواست محفوظ کریں — ٹوکن بن جائے گا", saving: "محفوظ ہو رہا ہے…",
  donorName: "عطیہ دہندے کا نام (اختیاری — خالی چھوڑا تو گمنام)", donorNamePh: "مثلاً: احمد رضا",
  donorMobile: "موبائل نمبر * (ٹیم اسی پر رابطہ کرے گی)", rationForArea: "راشن کس علاقے کے لیے ہے",
  donorNotePh: "کوئی خاص بات…", saveDonor: "عطیہ دہندہ محفوظ کریں",
  msgDemoLoaded: "ڈیمو ڈیٹا لوڈ ہو گیا۔", msgDemoRemoved: "ڈیمو ڈیٹا ہٹا دیا گیا۔", msgNoteSaved: "نوٹ محفوظ ہو گیا۔",
  msgRequestDeleted: "درخواست حذف ہو گئی۔", msgDonorDeleted: "عطیہ دہندہ حذف ہو گیا۔",
  msgRequestCreated: (t) => `درخواست ${t} بن گئی — اب کال باقی ہے۔`,
  msgDonorCreated: (n, c) => `عطیہ دہندہ ${n} شامل ہو گیا — ڈونیشن کوڈ ${c}، ٹیم رابطہ کرے گی۔`,
  agoNow: "ابھی", agoMin: (n) => `${n} منٹ پہلے`, agoHours: (n) => `${n} گھنٹے پہلے`,
  agoYesterday: "کل", agoDays: (n) => `${n} دن پہلے`,
  actRequestCreated: (token, area) => `درخواست ${token} بن گئی (${area})۔`,
  actDonorAdded: (name, code, area) => `عطیہ دہندہ ${name} (${code}) شامل ہو گیا (راشن کا علاقہ: ${area})۔ ٹیم رابطہ کرے گی۔`,
  close: "بند کریں", searchLabel: "نام، ٹوکن، ڈونیشن کوڈ، موبائل یا علاقہ تلاش کریں",
  areaFilterLabel: "علاقے کے مطابق فلٹر", statusFilterLabel: "حالت کے مطابق فلٹر",
  themeDark: "ڈارک موڈ", themeLight: "لائٹ موڈ",
  loginTitle: "ایڈمن لاگ اِن", loginSub: "ڈیش بورڈ کھولنے کے لیے اپنا ای میل اور پاس ورڈ لکھیں۔",
  setupTitle: "اپنا ایڈمن اکاؤنٹ بنائیں", setupSub: "پہلی دفعہ ہے — وہ ای میل اور پاس ورڈ بنائیں جس سے آپ اس پورٹل میں لاگ اِن کریں گے۔ پاس ورڈ کم از کم ۱۰ حروف کا ہو، حروف اور نمبر دونوں کے ساتھ۔ پاس ورڈ سنبھال کر رکھیں؛ یہ دوبارہ نظر نہیں آئے گا۔",
  email: "ای میل", password: "پاس ورڈ", confirmPassword: "پاس ورڈ دوبارہ لکھیں",
  showPassword: "پاس ورڈ دکھائیں", hidePassword: "پاس ورڈ چھپائیں",
  loginBtn: "لاگ اِن کریں", loggingIn: "انتظار کریں…", createAccountBtn: "اکاؤنٹ بنائیں اور پورٹل کھولیں", logout: "لاگ آؤٹ",
  passwordTooShort: "پاس ورڈ کم از کم ۱۰ حروف کا ہو، حروف اور نمبر دونوں کے ساتھ۔",
  passwordMismatch: "دونوں پاس ورڈ ایک جیسے نہیں ہیں۔",
  emailInvalid: "صحیح ای میل لکھیں۔",
};

const sd: Dict = {
  title: "سفر ساٿي — ايڊمن پورٽل",
  subtitle: "راشن درخواستن، تصديق ۽ عطيو ڏيندڙن جو دفتر — ڪراچي",
  addRequest: "درخواست شامل ڪريو", addDonor: "عطيو ڏيندڙ شامل ڪريو",
  demoBanner: "هي ڊيمو ڊيٽا آهي — نموني درخواستون/عطيو ڏيندڙ ته جيئن پورٽل آزمائي سگهجي. اصل ڪلائنٽ درخواستون هتي الڳ نظر اچن ٿيون، ڊيمو ليبل کان سواءِ.",
  demoRemove: "ڊيمو ڊيٽا هٽايو", demo: "ڊيمو",
  loading: "لوڊ ٿي رهيو آهي…", retry: "ٻيهر ڪوشش ڪريو", loadFailed: "ڊيٽا لوڊ نه ٿيو.",
  emptyTitle: "اڃا ڪا درخواست ناهي",
  emptyBody: "پورٽل خالي آهي. مٿان پهرين درخواست يا عطيو ڏيندڙ شامل ڪريو، يا ڊيمو ڊيٽا لوڊ ڪري پورو عمل (ڪال ← وزٽ ← ڊليوري/رد) آزمايو.",
  loadDemo: "ڊيمو ڊيٽا لوڊ ڪريو", loadingDemo: "لوڊ ٿي رهيو آهي…",
  step: "مرحلو", summary: "خلاصو", attention: "ڌيان گهرجي", attentionSub: "سڀ کان پراڻي رهيل پهرين",
  recentActivity: "تازي سرگرمي", noActivity: "اڃا ڪا سرگرمي ناهي.", noPending: "ڪو ڪم رهيل ناهي — سڀ مڪمل آهي. 🎉",
  activeRequests: "فعال درخواستون", deliveryPackages: "ڊليوري لاءِ پيڪج", deliveredPackages: "ڊليور ٿيل پيڪج",
  totalDonors: "ڪل عطيو ڏيندڙ", donorPackages: "عطيو ڏيندڙن جا پيڪج (واعدو ٿيل)", donorsWaiting: "عطيو ڏيندڙ — رابطو باقي",
  cashPledge: "عطيو ڏيندڙن جي نقد رقم:", packageRule: "هر ۴ ماڻهن تي ۱ راشن پيڪج — پيڪج انهي حساب سان ٺهن ٿا.",
  searchPlaceholder: "نالو، ٽوڪن، ڊونيشن ڪوڊ، موبائيل يا علائقو ڳوليو…",
  allAreas: "سڀ علائقا", allStatuses: "سڀ حالتون",
  noRequestsFilter: "هن فلٽر ۾ ڪا درخواست نه ملي.", noDonorsFilter: "هن فلٽر ۾ ڪو عطيو ڏيندڙ نه مليو.",
  people: "ماڻهو", pkg: "پيڪج", rationArea: "راشن جو علائقو", neededMost: "جتي سڀ کان وڌيڪ ضرورت هجي",
  dashboard: "ڊيش بورڊ", requests: "درخواستون", donors: "عطيا / عطيو ڏيندڙ",
  latestRequests: "تازيون درخواستون", latestDonations: "تازا عطيا", viewAll: "سڀ ڏسو",
  status: { new: "نئين درخواست — ڪال باقي", called: "ڪال ٿي وئي", visit_pending: "گهر وزٽ تصديق باقي", verified: "تصديق ٿيل — ڊليوري باقي", delivered: "راشن ملي ويو", rejected: "رد ٿيل", cancelled: "منسوخ" },
  statusNext: { new: "ڪال ڪريو", called: "وزٽ طئي ڪريو", visit_pending: "وزٽ کان پوءِ فيصلو", verified: "ڊليوري ڪريو", delivered: "مڪمل", rejected: "بند", cancelled: "بند" },
  donorStatus: { new: "نئون — رابطو باقي", contacted: "رابطو ٿي ويو", collected: "وصول ٿي ويو", thanked: "مهرباني موڪلي وئي" },
  urgent: "تڪڙو", veryUrgent: "تمام تڪڙو",
  flowNote: "پهرين فون ڪال، پوءِ ٽيم جو گهر وزٽ — تصديق ٿئي ته ڊليوري، نه ته رد. ڪو رائيڊر ناهي.",
  token: "ٽوڪن", mobile: "موبائيل", cnicMasked: "شناختي ڪارڊ نمبر", areaLocation: "علائقو / لوڪيشن",
  address: "پتو", family: "خاندان", packages: "پيڪج", packagesRule: "هر ۴ ماڻهن تي ۱",
  requestDate: "درخواست جي تاريخ", note: "نوٽ", rejectReason: "رد ڪرڻ جو سبب",
  callDoneBtn: "فون ڪال", visitBtn: "گهر وزٽ طئي آهي — تصديق باقي",
  verifyBtn: "وزٽ تصديق ٿي وئي", deliverBtn: "راشن ڊليور ٿي ويو",
  reopenBtn: "ٻيهر کوليو (ڪال باقي)", rejectBtn: "رد ڪريو",
  rejectReasonLabel: "رد ڪرڻ جو سبب (ضروري آهي)",
  rejectPlaceholder: "مثال: وزٽ ۾ ضرورت ثابت نه ٿي / نمبر بند آهي…",
  confirmReject: "رد جي تصديق ڪريو", back: "واپس",
  teamNote: "ٽيم نوٽ شامل ڪريو", teamNotePlaceholder: "ڪال/وزٽ جي تفصيل لکو…", save: "محفوظ ڪريو",
  history: "تاريخ", noHistory: "اڃا تاريخ ناهي.",
  deleteRequest: "هي درخواست ختم ڪريو", deleteDonor: "هي عطيو ڏيندڙ ختم ڪريو",
  confirmDelete: "پڪو ختم ڪريو؟", yesDelete: "ها، ختم ڪريو", no: "نه",
  donationCode: "ڊونيشن ڪوڊ (سلپ تي)", donationType: "عطئي جو قسم",
  rationPackages: "راشن پيڪج", cash: "نقد", rationCash: "راشن + نقد",
  amount: "رقم", date: "تاريخ",
  donorSlipNote: "عطيو ڏيندڙ کي سلپ ملي ٿي جنهن تي نالو، موبائيل، QR ڪوڊ ۽ اهو ئي ڊونيشن ڪوڊ هوندو آهي — ٽيم سلپ کي انهي ڪوڊ سان ملائي سگهي ٿي. عطئي کان پوءِ ٽيم موبائيل تي رابطو ڪندي؛ شناختي ڪارڊ يا پتو نه ورتو ويندو آهي.",
  contactedBtn: "ٽيم رابطو ڪري ورتو", collectedBtn: "عطيو وصول ٿي ويو", thankedBtn: "مهرباني موڪلي وئي",
  newRequestTitle: "نئين راشن درخواست (ايڊمن اندراج)", newDonorTitle: "نئون عطيو ڏيندڙ (ايڊمن اندراج) — ٽيم رابطو ڪندي",
  familyName: "خاندان / سربراهه جو نالو *", familyNamePh: "مثال: فاطمه بي بي",
  mobileReq: "موبائيل نمبر *", cnicSaveMasked: "شناختي ڪارڊ (لڪائي محفوظ ٿيندو)",
  areaReq: "علائقو / لوڪيشن *", familySize: "خاندان جا ماڻهو *",
  fullAddress: "پورو پتو", addressPh: "گهر، گلي، محلو…",
  urgency: "تڪڙ", normal: "عام", notePh: "حالت جي تفصيل…",
  saveRequest: "درخواست محفوظ ڪريو — ٽوڪن ٺهي ويندو", saving: "محفوظ ٿي رهيو آهي…",
  donorName: "عطيو ڏيندڙ جو نالو (اختياري — خالي ڇڏيو ته گمنام)", donorNamePh: "مثال: احمد رضا",
  donorMobile: "موبائيل نمبر * (ٽيم انهي تي رابطو ڪندي)", rationForArea: "راشن ڪهڙي علائقي لاءِ آهي",
  donorNotePh: "ڪا خاص ڳالهه…", saveDonor: "عطيو ڏيندڙ محفوظ ڪريو",
  msgDemoLoaded: "ڊيمو ڊيٽا لوڊ ٿي ويو.", msgDemoRemoved: "ڊيمو ڊيٽا هٽايو ويو.", msgNoteSaved: "نوٽ محفوظ ٿي ويو.",
  msgRequestDeleted: "درخواست ختم ٿي وئي.", msgDonorDeleted: "عطيو ڏيندڙ ختم ٿي ويو.",
  msgRequestCreated: (t) => `درخواست ${t} ٺهي وئي — هاڻي ڪال باقي آهي.`,
  msgDonorCreated: (n, c) => `عطيو ڏيندڙ ${n} شامل ٿي ويو — ڊونيشن ڪوڊ ${c}، ٽيم رابطو ڪندي.`,
  agoNow: "هاڻي", agoMin: (n) => `${n} منٽ اڳ`, agoHours: (n) => `${n} ڪلاڪ اڳ`,
  agoYesterday: "ڪالهه", agoDays: (n) => `${n} ڏينهن اڳ`,
  actRequestCreated: (token, area) => `درخواست ${token} ٺهي وئي (${area}).`,
  actDonorAdded: (name, code, area) => `عطيو ڏيندڙ ${name} (${code}) شامل ٿي ويو (راشن جو علائقو: ${area}). ٽيم رابطو ڪندي.`,
  close: "بند ڪريو", searchLabel: "نالو، ٽوڪن، ڊونيشن ڪوڊ، موبائيل يا علائقو ڳوليو",
  areaFilterLabel: "علائقي موجب فلٽر", statusFilterLabel: "حالت موجب فلٽر",
  themeDark: "ڊارڪ موڊ", themeLight: "لائيٽ موڊ",
  loginTitle: "ايڊمن لاگ اِن", loginSub: "ڊيش بورڊ کولڻ لاءِ پنهنجو اي ميل ۽ پاسورڊ لکو.",
  setupTitle: "پنهنجو ايڊمن اڪائونٽ ٺاهيو", setupSub: "پهريون ڀيرو آهي — اهو اي ميل ۽ پاسورڊ ٺاهيو جنهن سان توهان هن پورٽل ۾ لاگ اِن ڪندا. پاسورڊ گهٽ ۾ گهٽ ۱۰ اکرن جو هجي، اکر ۽ نمبر ٻنهي سان. پاسورڊ سنڀالي رکو؛ اهو ٻيهر نظر نه ايندو.",
  email: "اي ميل", password: "پاسورڊ", confirmPassword: "پاسورڊ ٻيهر لکو",
  showPassword: "پاسورڊ ڏيکاريو", hidePassword: "پاسورڊ لڪايو",
  loginBtn: "لاگ اِن ڪريو", loggingIn: "انتظار ڪريو…", createAccountBtn: "اڪائونٽ ٺاهيو ۽ پورٽل کوليو", logout: "لاگ آئوٽ",
  passwordTooShort: "پاسورڊ گهٽ ۾ گهٽ ۱۰ اکرن جو هجي، اکر ۽ نمبر ٻنهي سان.",
  passwordMismatch: "ٻئي پاسورڊ هڪجهڙا ناهن.",
  emailInvalid: "صحيح اي ميل لکو.",
};

export const STR: Record<Lang, Dict> = { ur, en, sd };
