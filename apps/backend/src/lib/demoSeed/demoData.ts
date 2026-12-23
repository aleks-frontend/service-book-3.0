/** The fictional content of the demo shop. Everything here is invented. */

export const DEMO_SHOP = {
  name: "Bit Servis Novi Sad",
  address: "Bulevar Primera 12, 21000 Novi Sad",
  phone: "021 555 0142",
  email: "info@bitservis.example.com",
  taxId: "100000007",
};

export const DEMO_ACTIONS = [
  { name: "Dijagnostika", price: 1000 },
  { name: "Čišćenje laptopa od prašine i zamena paste", price: 2500 },
  { name: "Čišćenje desktop računara", price: 1500 },
  { name: "Proširenje RAM memorije", price: 800 },
  { name: "Ugradnja SSD diska", price: 1200 },
  { name: "Kloniranje diska na SSD", price: 1800 },
  { name: "Zamena ekrana na laptopu", price: 4500 },
  { name: "Zamena tastature na laptopu", price: 2500 },
  { name: "Zamena šarki na laptopu", price: 3500 },
  { name: "Zamena baterije na laptopu", price: 1500 },
  { name: "Zamena napajanja na računaru", price: 1500 },
  { name: "Spasavanje podataka", price: 6000 },
  { name: "Reinstalacija Windows-a", price: 2000 },
  { name: "Uklanjanje virusa", price: 1800 },
  { name: "Instalacija Office paketa", price: 1000 },
  { name: "Instalacija drajvera", price: 800 },
  { name: "Popravka monitora (kondenzatori)", price: 3500 },
  { name: "Zamena konektora za punjenje", price: 3000 },
] as const;

export const FIRST_NAMES = [
  "Milan",
  "Jelena",
  "Nenad",
  "Marija",
  "Stefan",
  "Ivana",
  "Dušan",
  "Tijana",
  "Vladimir",
  "Katarina",
  "Željko",
  "Sanja",
  "Đorđe",
  "Milica",
  "Nikola",
  "Jovana",
  "Aleksandar",
  "Danijela",
  "Branko",
  "Snežana",
  "Čedomir",
  "Mirjana",
  "Predrag",
  "Tamara",
];
export const LAST_NAMES = [
  "Petrović",
  "Jovanović",
  "Nikolić",
  "Marković",
  "Đorđević",
  "Stojanović",
  "Ilić",
  "Pavlović",
  "Radović",
  "Simić",
  "Kostić",
  "Lazić",
  "Mitrović",
  "Savić",
  "Todorović",
  "Ćirić",
  "Živković",
  "Vuković",
  "Stanković",
  "Milošević",
];
export const HUNGARIAN_NAMES = [
  "Nagy István",
  "Szabó Erika",
  "Tóth László",
  "Kovács Zoltán",
  "Horváth Ildikó",
  "Varga Gábor",
  "Kiss Katalin",
  "Fehér Árpád",
  "Szűcs Ödön",
  "Molnár Tibor",
  "Takács Anikó",
  "Juhász Béla",
  "Kőszegi Zsuzsanna",
  "Mészáros Attila",
  "Balogh Réka",
];

export const STREETS = [
  "Bulevar oslobođenja",
  "Futoška",
  "Jevrejska",
  "Zmaj Jovina",
  "Njegoševa",
  "Kisačka",
  "Rumenačka",
  "Temerinska",
  "Sentandrejski put",
  "Cara Dušana",
];

export type DeviceKind = "laptop" | "desktop" | "monitor" | "accessory";

export const DEVICE_MODELS: Record<DeviceKind, { manufacturer: string | null; model: string }[]> = {
  laptop: [
    { manufacturer: "Lenovo", model: "ThinkPad T480" },
    { manufacturer: "Lenovo", model: "IdeaPad 3 15" },
    { manufacturer: "HP", model: "ProBook 450 G7" },
    { manufacturer: "HP", model: "Pavilion 15" },
    { manufacturer: "Dell", model: "Latitude 5490" },
    { manufacturer: "Dell", model: "Inspiron 3593" },
    { manufacturer: "Asus", model: "VivoBook X515" },
    { manufacturer: "Acer", model: "Aspire 5 A515" },
    { manufacturer: "Apple", model: "MacBook Air 2017" },
    { manufacturer: "MSI", model: "GF63 Thin" },
  ],
  desktop: [
    { manufacturer: "Dell", model: "OptiPlex 7010" },
    { manufacturer: "HP", model: "EliteDesk 800 G2" },
    { manufacturer: "Lenovo", model: "ThinkCentre M720" },
    { manufacturer: null, model: "Sklopljen računar (i5, 16 GB)" },
    { manufacturer: null, model: "Gejming računar (Ryzen 5)" },
  ],
  monitor: [
    { manufacturer: "Samsung", model: "S24F350" },
    { manufacturer: "LG", model: "24MK430H" },
    { manufacturer: "Dell", model: "P2419H" },
    { manufacturer: "AOC", model: "27B2H" },
  ],
  accessory: [
    { manufacturer: null, model: "Punjač za laptop 65W" },
    { manufacturer: null, model: "USB-C kabl" },
    { manufacturer: null, model: "Eksterni hard disk 1 TB" },
  ],
};

/** A fault with what the counter wrote down, the work done and what the customer is told. */
export type Scenario = {
  /** Stable key (photo plans point to it), unlike the description, which is only text. */
  id: string;
  kinds: DeviceKind[];
  description: string;
  report: string;
  work: { action: (typeof DEMO_ACTIONS)[number]["name"]; quantity?: number }[];
};

export const SCENARIOS: Scenario[] = [
  {
    kinds: ["laptop"],
    id: "overheating",
    description: "Pregreva se i gasi",
    report:
      "Očišćen sistem hlađenja od prašine, zamenjena termalna pasta. Temperature su u normali.",
    work: [{ action: "Dijagnostika" }, { action: "Čišćenje laptopa od prašine i zamena paste" }],
  },
  {
    kinds: ["laptop", "desktop"],
    id: "slow-boot",
    description: "Spor, dugo se pali",
    report: "Ugrađen SSD disk i izvršeno kloniranje sistema. Računar se pali za nekoliko sekundi.",
    work: [{ action: "Ugradnja SSD diska" }, { action: "Kloniranje diska na SSD" }],
  },
  {
    kinds: ["laptop", "desktop"],
    id: "more-ram",
    description: "Treba više RAM memorije",
    report: "Dodata RAM memorija, sistem testiran bez grešaka.",
    work: [{ action: "Proširenje RAM memorije" }],
  },
  {
    kinds: ["laptop"],
    id: "keyboard",
    description: "Ne radi tastatura, nedostaju tasteri",
    report: "Zamenjena tastatura. Provereni svi tasteri.",
    work: [{ action: "Zamena tastature na laptopu" }],
  },
  {
    kinds: ["laptop"],
    id: "broken-screen",
    description: "Razbijen ekran",
    report: "Zamenjen ekran na laptopu, testirano bez mrtvih piksela.",
    work: [{ action: "Dijagnostika" }, { action: "Zamena ekrana na laptopu" }],
  },
  {
    kinds: ["laptop"],
    id: "hinge",
    description: "Pukla šarka, poklopac se ljulja",
    report: "Zamenjene šarke i učvršćeno kućište.",
    work: [{ action: "Zamena šarki na laptopu" }],
  },
  {
    kinds: ["laptop"],
    id: "battery",
    description: "Baterija se brzo prazni",
    report: "Zamenjena baterija. Laptop radi oko pet sati bez punjača.",
    work: [{ action: "Zamena baterije na laptopu" }],
  },
  {
    kinds: ["laptop"],
    id: "loose-charge-port",
    description: "Ne puni se, konektor labav",
    report: "Zamenjen konektor za punjenje, punjenje radi ispravno.",
    work: [{ action: "Dijagnostika" }, { action: "Zamena konektora za punjenje" }],
  },
  {
    kinds: ["desktop"],
    id: "desktop-wont-start",
    description: "Ne pali se",
    report: "Zamenjeno napajanje, očišćena unutrašnjost računara. Računar radi.",
    work: [
      { action: "Dijagnostika" },
      { action: "Zamena napajanja na računaru" },
      { action: "Čišćenje desktop računara" },
    ],
  },
  {
    kinds: ["desktop", "laptop"],
    id: "data-rescue",
    description: "Spasiti podatke sa diska",
    report: "Podaci su spaseni i preneti na novi disk.",
    work: [{ action: "Dijagnostika" }, { action: "Spasavanje podataka" }],
  },
  {
    kinds: ["desktop", "laptop"],
    id: "viruses",
    description: "Virusi, iskaču reklame",
    report: "Uklonjeni zlonamerni programi, sistem ažuriran.",
    work: [{ action: "Uklanjanje virusa" }],
  },
  {
    kinds: ["desktop", "laptop"],
    id: "reinstall",
    description: "Reinstalacija Windows-a i programa",
    report: "Instaliran Windows, drajveri i Office paket.",
    work: [
      { action: "Reinstalacija Windows-a" },
      { action: "Instalacija drajvera" },
      { action: "Instalacija Office paketa" },
    ],
  },
  {
    kinds: ["monitor"],
    id: "monitor",
    description: "Monitor se ne pali, treperi",
    report: "Zamenjeni kondenzatori na napajanju monitora.",
    work: [{ action: "Dijagnostika" }, { action: "Popravka monitora (kondenzatori)" }],
  },
  {
    kinds: ["accessory"],
    id: "laptop-wont-charge",
    description: "Ne puni laptop",
    report: "Proverena oprema, utvrđeno da je ispravna uz zamenu konektora.",
    work: [{ action: "Dijagnostika" }],
  },
];

/** Devices the shop sells (generic devices, no owner): a sale line refers to one. */
export const SALE_DEVICES = [
  { manufacturer: "Kingston", model: "A400 SSD 480 GB", price: 5500 },
  { manufacturer: "Samsung", model: "S22F350 monitor (polovan)", price: 6500 },
  { manufacturer: "Crucial", model: "DDR4 8 GB 3200 MHz", price: 3200 },
  { manufacturer: null, model: 'Torba za laptop 15.6"', price: 1800 },
];

/** Work that sometimes comes on top of a scenario. */
export const EXTRA_WORK: (typeof DEMO_ACTIONS)[number]["name"][] = [
  "Instalacija drajvera",
  "Uklanjanje virusa",
  "Čišćenje desktop računara",
  "Instalacija Office paketa",
  "Dijagnostika",
];

/** What the counter jots down in a service's log while it is being worked on. */
export const STAFF_NOTES = [
  "Pozvan klijent, javlja se sutra.",
  "Čekamo deo od dobavljača.",
  "Klijent odobrio cenu telefonom.",
  "Deo stigao, nastavljamo sa popravkom.",
  "Ostavio punjač uz uređaj.",
  "Zvao klijent, pita kada će biti gotovo.",
  "Dodatno pronađena prašina i istrošena termalna pasta.",
  "Testiranje u toku, nema grešaka.",
  "Klijent preuzima u petak posle podne.",
  "Poslata poruka da je uređaj spreman.",
  "Disk pokazuje loše sektore, preporučena zamena.",
  "Klijent traži račun na firmu.",
];
