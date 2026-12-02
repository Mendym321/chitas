// The Rambam's books by the names people learning them use: "Hilchos Malveh
// V'Loveh", not Sefaria's English "Creditor and Debtor". Only what's shown
// changes; refs, guide keys and saved data keep Sefaria's English names.
const RAMBAM_HE_NAMES = {
  'Foundations of the Torah': 'Yesodei HaTorah',
  'Human Dispositions': "De'os",
  'Torah Study': 'Talmud Torah',
  'Foreign Worship and Customs of the Nations': 'Avodah Zarah',
  'Repentance': 'Teshuvah',
  'Reading the Shema': "Krias Shema",
  'Prayer and the Priestly Blessing': "Tefillah U'Birkas Kohanim",
  'Tefillin, Mezuzah and the Torah Scroll': "Tefillin U'Mezuzah V'Sefer Torah",
  'Fringes': 'Tzitzis',
  'Blessings': 'Brachos',
  'Circumcision': 'Milah',
  'The Order of Prayer': 'Seder HaTefillah',
  'Sabbath': 'Shabbos',
  'Eruvin': 'Eruvin',
  'Rest on the Tenth of Tishrei': 'Shvisas Asor',
  'Rest on a Holiday': 'Shvisas Yom Tov',
  'Leavened and Unleavened Bread': "Chametz U'Matzah",
  'Shofar, Sukkah and Lulav': "Shofar V'Sukkah V'Lulav",
  'Sheqel Dues': 'Shekalim',
  'Sanctification of the New Month': 'Kiddush HaChodesh',
  'Fasts': 'Taaniyos',
  'Scroll of Esther and Hanukkah': "Megillah V'Chanukah",
  'Marriage': 'Ishus',
  'Divorce': 'Gerushin',
  'Levirate Marriage and Release': "Yibum V'Chalitzah",
  'Virgin Maiden': 'Naarah Besulah',
  'Woman Suspected of Infidelity': 'Sotah',
  'Forbidden Intercourse': 'Issurei Biah',
  'Forbidden Foods': 'Maachalos Assuros',
  'Ritual Slaughter': 'Shechitah',
  'Oaths': 'Shevuos',
  'Vows': 'Nedarim',
  'Nazariteship': 'Nezirus',
  'Appraisals and Devoted Property': 'Arachin VaCharamin',
  'Diverse Species': 'Kilayim',
  'Gifts to the Poor': 'Matnos Aniyim',
  'Heave Offerings': 'Terumos',
  'Tithes': 'Maasros',
  "Second Tithes and Fourth Year's Fruit": "Maaser Sheni V'Neta Revai",
  'First Fruits and other Gifts to Priests Outside the Sanctuary': 'Bikkurim',
  'Sabbatical Year and the Jubilee': "Shemitah V'Yovel",
  'The Chosen Temple': 'Beis HaBechirah',
  'Vessels of the Sanctuary and Those Who Serve Therein': 'Klei HaMikdash',
  'Admission into the Sanctuary': 'Bias HaMikdash',
  'Things Forbidden on the Altar': "Issurei HaMizbe'ach",
  'Sacrificial Procedure': 'Maaseh HaKorbanos',
  'Daily Offerings and Additional Offerings': "Temidin U'Musafin",
  'Sacrifices Rendered Unfit': 'Pesulei HaMukdashin',
  'Service on the Day of Atonement': 'Avodas Yom HaKippurim',
  'Trespass': "Me'ilah",
  'Paschal Offering': 'Korban Pesach',
  'Festival Offering': 'Chagigah',
  'Firstlings': 'Bechoros',
  'Offerings for Unintentional Transgressions': 'Shegagos',
  'Offerings for Those with Incomplete Atonement': 'Mechusrei Kaparah',
  'Substitution': 'Temurah',
  'Defilement by a Corpse': 'Tumas Mes',
  'Red Heifer': 'Parah Adumah',
  'Defilement by Leprosy': 'Tumas Tzaraas',
  'Those Who Defile Bed or Seat': "Metamei Mishkav U'Moshav",
  'Other Sources of Defilement': "She'ar Avos HaTumos",
  'Defilement of Foods': 'Tumas Ochalin',
  'Vessels': 'Keilim',
  'Immersion Pools': 'Mikvaos',
  'Damages to Property': 'Nizkei Mamon',
  'Theft': 'Geneivah',
  'Robbery and Lost Property': "Gezeilah V'Aveidah",
  'One Who Injures a Person or Property': "Chovel U'Mazik",
  'Murderer and the Preservation of Life': "Rotze'ach U'Shmiras Nefesh",
  'Sales': 'Mechirah',
  'Ownerless Property and Gifts': "Zechiyah U'Matanah",
  'Neighbors': 'Shechenim',
  'Agents and Partners': "Sheluchin V'Shutfin",
  'Slaves': 'Avadim',
  'Hiring': 'Sechirus',
  'Borrowing and Deposit': "She'eilah U'Fikadon",
  'Creditor and Debtor': "Malveh V'Loveh",
  'Plaintiff and Defendant': "To'en V'Nit'an",
  'Inheritances': 'Nachalos',
  'The Sanhedrin and the Penalties within Their Jurisdiction': 'Sanhedrin',
  'Testimony': 'Edus',
  'Rebels': 'Mamrim',
  'Mourning': 'Avel',
  'Kings and Wars': "Melachim U'Milchamos",
};
// Not "Hilchos ...": the order of prayers is a list, not laws
const RAMBAM_NOT_HILCHOS = new Set(['the order of prayer']);
// By lower case: Hebcal writes a few names with other capitals ("Those who Serve Therein")
const _RAMBAM_BY_LOWER = Object.fromEntries(Object.entries(RAMBAM_HE_NAMES).map(([en, he]) => [en.toLowerCase(), he]));

// One book: "Creditor and Debtor" → "Hilchos Malveh V'Loveh" (an unknown name stays as it is)
function rambamBookName(en) {
  const k = String(en || '').toLowerCase(), he = _RAMBAM_BY_LOWER[k];
  return !he ? en : RAMBAM_NOT_HILCHOS.has(k) ? he : 'Hilchos ' + he;
}

// Any text naming books, e.g. a calendar title "Creditor and Debtor 20-22":
// each English book name becomes its Hebrew name (longest names first, so
// "Vessels of the Sanctuary…" isn't taken for "Vessels")
const _RAMBAM_NAME_RE = new RegExp('(^|[\\s,·;(])(' + Object.keys(RAMBAM_HE_NAMES)
  .sort((a, b) => b.length - a.length).map(s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')(?=$|[\\s,·;)\\d])', 'gi');
function rambamBookNames(text) {
  return String(text || '').replace(_RAMBAM_NAME_RE, (m, pre, en) => pre + rambamBookName(en));
}

if (typeof module !== 'undefined') module.exports = { RAMBAM_HE_NAMES, rambamBookName, rambamBookNames };
