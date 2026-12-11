#!/usr/bin/env python3
"""Import round world flags and generate signup phone-country tables."""

from __future__ import annotations

import json
import re
import unicodedata
import zipfile
from pathlib import Path

ZIP_PATH = Path("/Users/ygorfrancisco/Downloads/Round world flags.zip")
ROOT = Path(__file__).resolve().parents[1]
FLAGS_DIR = ROOT / "public" / "assets" / "flags"
FRONT_TS = ROOT / "src" / "lib" / "phone" / "worldPhoneCountries.generated.ts"
FN_TS = ROOT / "functions" / "src" / "auth" / "worldPhoneCountries.generated.ts"

# Skip subnational / org / unrecognized flags — not independent E.164 destinations.
SKIP_FLAGS = {
    "abkhazia",
    "azores islands",
    "balearic islands",
    "basque country",
    "british columbia",
    "canary islands",
    "ceuta",
    "corsica",
    "england",
    "european union",
    "galapagos islands",
    "hawaii",
    "madeira",
    "melilla",
    "nato",
    "northern cyprus",
    "orkney islands",
    "ossetia",
    "rapa nui",
    "saba island",
    "sahrawi arab democratic republic",
    "sardinia",
    "scotland",
    "sint eustatius",
    "somaliland",
    "tibet",
    "transnistria",
    "united nations",
    "wales",
}

# flag-file stem (normalized) -> ISO2
FLAG_ISO = {
    "afghanistan": "AF",
    "aland islands": "AX",
    "albania": "AL",
    "algeria": "DZ",
    "american samoa": "AS",
    "andorra": "AD",
    "angola": "AO",
    "anguilla": "AI",
    "antigua and barbuda": "AG",
    "argentina": "AR",
    "armenia": "AM",
    "aruba": "AW",
    "australia": "AU",
    "austria": "AT",
    "azerbaijan": "AZ",
    "bahamas": "BS",
    "bahrain": "BH",
    "bangladesh": "BD",
    "barbados": "BB",
    "belarus": "BY",
    "belgium": "BE",
    "belize": "BZ",
    "benin": "BJ",
    "bermuda": "BM",
    "bhutan": "BT",
    "bolivia": "BO",
    "bonaire": "BQ",
    "bosnia and herzegovina": "BA",
    "botswana": "BW",
    "brazil": "BR",
    "british indian ocean territory": "IO",
    "british virgin islands": "VG",
    "brunei": "BN",
    "bulgaria": "BG",
    "burkina faso": "BF",
    "burundi": "BI",
    "cambodia": "KH",
    "cameroon": "CM",
    "canada": "CA",
    "cape verde": "CV",
    "cayman islands": "KY",
    "central african republic": "CF",
    "chad": "TD",
    "chile": "CL",
    "china": "CN",
    "cocos island": "CC",
    "colombia": "CO",
    "comoros": "KM",
    "cook islands": "CK",
    "costa rica": "CR",
    "croatia": "HR",
    "cuba": "CU",
    "curacao": "CW",
    "cyprus": "CY",
    "czech republic": "CZ",
    "democratic republic of congo": "CD",
    "denmark": "DK",
    "djibouti": "DJ",
    "dominica": "DM",
    "dominican republic": "DO",
    "east timor": "TL",
    "ecuador": "EC",
    "egypt": "EG",
    "el salvador": "SV",
    "equatorial guinea": "GQ",
    "eritrea": "ER",
    "estonia": "EE",
    "ethiopia": "ET",
    "falkland islands": "FK",
    "faroe islands": "FO",
    "fiji": "FJ",
    "finland": "FI",
    "france": "FR",
    "french polynesia": "PF",
    "gabon": "GA",
    "gambia": "GM",
    "georgia": "GE",
    "germany": "DE",
    "ghana": "GH",
    "gibraltar": "GI",
    "greece": "GR",
    "greenland": "GL",
    "grenada": "GD",
    "guam": "GU",
    "guatemala": "GT",
    "guernsey": "GG",
    "guinea": "GN",
    "guinea bissau": "GW",
    "guyana": "GY",
    "haiti": "HT",
    "honduras": "HN",
    "hong kong": "HK",
    "hungary": "HU",
    "iceland": "IS",
    "india": "IN",
    "indonesia": "ID",
    "iran": "IR",
    "iraq": "IQ",
    "ireland": "IE",
    "isle of man": "IM",
    "israel": "IL",
    "italy": "IT",
    "ivory coast": "CI",
    "jamaica": "JM",
    "japan": "JP",
    "jersey": "JE",
    "jordan": "JO",
    "kazakhstan": "KZ",
    "kenya": "KE",
    "kiribati": "KI",
    "kosovo": "XK",
    "kuwait": "KW",
    "kyrgyzstan": "KG",
    "laos": "LA",
    "latvia": "LV",
    "lebanon": "LB",
    "lesotho": "LS",
    "liberia": "LR",
    "libya": "LY",
    "liechtenstein": "LI",
    "lithuania": "LT",
    "luxembourg": "LU",
    "macao": "MO",
    "madagascar": "MG",
    "malawi": "MW",
    "malaysia": "MY",
    "maldives": "MV",
    "mali": "ML",
    "malta": "MT",
    "marshall island": "MH",
    "martinique": "MQ",
    "mauritania": "MR",
    "mauritius": "MU",
    "mexico": "MX",
    "micronesia": "FM",
    "moldova": "MD",
    "monaco": "MC",
    "mongolia": "MN",
    "montenegro": "ME",
    "montserrat": "MS",
    "morocco": "MA",
    "mozambique": "MZ",
    "myanmar": "MM",
    "namibia": "NA",
    "nauru": "NR",
    "nepal": "NP",
    "netherlands": "NL",
    "new zealand": "NZ",
    "nicaragua": "NI",
    "niger": "NE",
    "nigeria": "NG",
    "niue": "NU",
    "norfolk island": "NF",
    "north korea": "KP",
    "northern marianas islands": "MP",
    "norway": "NO",
    "oman": "OM",
    "pakistan": "PK",
    "palau": "PW",
    "palestine": "PS",
    "panama": "PA",
    "papua new guinea": "PG",
    "paraguay": "PY",
    "peru": "PE",
    "philippines": "PH",
    "pitcairn islands": "PN",
    "poland": "PL",
    "portugal": "PT",
    "puerto rico": "PR",
    "qatar": "QA",
    "republic of macedonia": "MK",
    "republic of the congo": "CG",
    "romania": "RO",
    "russia": "RU",
    "rwanda": "RW",
    "samoa": "WS",
    "san marino": "SM",
    "sao tome and prince": "ST",
    "saudi arabia": "SA",
    "senegal": "SN",
    "serbia": "RS",
    "seychelles": "SC",
    "sierra leone": "SL",
    "singapore": "SG",
    "sint maarten": "SX",
    "slovakia": "SK",
    "slovenia": "SI",
    "solomon islands": "SB",
    "somalia": "SO",
    "south africa": "ZA",
    "south korea": "KR",
    "south sudan": "SS",
    "spain": "ES",
    "sri lanka": "LK",
    "st barts": "BL",
    "st lucia": "LC",
    "st vincent and the grenadines": "VC",
    "sudan": "SD",
    "suriname": "SR",
    "swaziland": "SZ",
    "sweden": "SE",
    "switzerland": "CH",
    "syria": "SY",
    "taiwan": "TW",
    "tajikistan": "TJ",
    "tanzania": "TZ",
    "thailand": "TH",
    "togo": "TG",
    "tokelau": "TK",
    "tonga": "TO",
    "trinidad and tobago": "TT",
    "tunisia": "TN",
    "turkey": "TR",
    "turkmenistan": "TM",
    "turks and caicos": "TC",
    "tuvalu": "TV",
    "uganda": "UG",
    "ukraine": "UA",
    "united arab emirates": "AE",
    "united kingdom": "GB",
    "united states": "US",
    "uruguay": "UY",
    "uzbekistan": "UZ",
    "vanuatu": "VU",
    "vatican city": "VA",
    "venezuela": "VE",
    "vietnam": "VN",
    "virgin islands": "VI",
    "yemen": "YE",
    "zambia": "ZM",
    "zimbabwe": "ZW",
}

# ISO2 -> (label, dial without +, min national, max national, stripLeadingZero)
# Lengths are typical mobile NSN ranges used to accept OTP sends.
META = {
    "AD": ("Andorra", "376", 6, 9, True),
    "AE": ("United Arab Emirates", "971", 8, 9, True),
    "AF": ("Afghanistan", "93", 8, 9, True),
    "AG": ("Antigua and Barbuda", "1", 10, 10, False),
    "AI": ("Anguilla", "1", 10, 10, False),
    "AL": ("Albania", "355", 8, 9, True),
    "AM": ("Armenia", "374", 8, 8, True),
    "AO": ("Angola", "244", 9, 9, True),
    "AR": ("Argentina", "54", 10, 11, True),
    "AS": ("American Samoa", "1", 10, 10, False),
    "AT": ("Austria", "43", 10, 13, True),
    "AU": ("Australia", "61", 9, 9, True),
    "AW": ("Aruba", "297", 7, 7, False),
    "AX": ("Åland Islands", "358", 7, 10, True),
    "AZ": ("Azerbaijan", "994", 9, 9, True),
    "BA": ("Bosnia and Herzegovina", "387", 8, 8, True),
    "BB": ("Barbados", "1", 10, 10, False),
    "BD": ("Bangladesh", "880", 8, 10, True),
    "BE": ("Belgium", "32", 8, 9, True),
    "BF": ("Burkina Faso", "226", 8, 8, True),
    "BG": ("Bulgaria", "359", 8, 9, True),
    "BH": ("Bahrain", "973", 8, 8, False),
    "BI": ("Burundi", "257", 8, 8, True),
    "BJ": ("Benin", "229", 8, 8, True),
    "BL": ("Saint Barthélemy", "590", 9, 9, True),
    "BM": ("Bermuda", "1", 10, 10, False),
    "BN": ("Brunei", "673", 7, 7, False),
    "BO": ("Bolivia", "591", 8, 8, True),
    "BQ": ("Bonaire", "599", 7, 7, False),
    "BR": ("Brazil", "55", 10, 11, True),
    "BS": ("Bahamas", "1", 10, 10, False),
    "BT": ("Bhutan", "975", 8, 8, True),
    "BW": ("Botswana", "267", 7, 8, True),
    "BY": ("Belarus", "375", 9, 9, True),
    "BZ": ("Belize", "501", 7, 7, False),
    "CA": ("Canada", "1", 10, 10, False),
    "CC": ("Cocos Islands", "61", 9, 9, True),
    "CD": ("DR Congo", "243", 9, 9, True),
    "CF": ("Central African Republic", "236", 8, 8, True),
    "CG": ("Republic of the Congo", "242", 9, 9, True),
    "CH": ("Switzerland", "41", 9, 9, True),
    "CI": ("Côte d'Ivoire", "225", 8, 10, True),
    "CK": ("Cook Islands", "682", 5, 5, False),
    "CL": ("Chile", "56", 9, 9, True),
    "CM": ("Cameroon", "237", 8, 9, True),
    "CN": ("China", "86", 11, 11, True),
    "CO": ("Colombia", "57", 10, 10, True),
    "CR": ("Costa Rica", "506", 8, 8, False),
    "CU": ("Cuba", "53", 8, 8, True),
    "CV": ("Cape Verde", "238", 7, 7, False),
    "CW": ("Curaçao", "599", 7, 8, False),
    "CY": ("Cyprus", "357", 8, 8, True),
    "CZ": ("Czechia", "420", 9, 9, False),
    "DE": ("Germany", "49", 10, 11, True),
    "DJ": ("Djibouti", "253", 8, 8, True),
    "DK": ("Denmark", "45", 8, 8, False),
    "DM": ("Dominica", "1", 10, 10, False),
    "DO": ("Dominican Republic", "1", 10, 10, False),
    "DZ": ("Algeria", "213", 9, 9, True),
    "EC": ("Ecuador", "593", 9, 9, True),
    "EE": ("Estonia", "372", 7, 8, True),
    "EG": ("Egypt", "20", 10, 10, True),
    "ER": ("Eritrea", "291", 7, 7, True),
    "ES": ("Spain", "34", 9, 9, False),
    "ET": ("Ethiopia", "251", 9, 9, True),
    "FI": ("Finland", "358", 9, 10, True),
    "FJ": ("Fiji", "679", 7, 7, False),
    "FK": ("Falkland Islands", "500", 5, 5, False),
    "FM": ("Micronesia", "691", 7, 7, False),
    "FO": ("Faroe Islands", "298", 6, 6, False),
    "FR": ("France", "33", 9, 9, True),
    "GA": ("Gabon", "241", 7, 8, True),
    "GB": ("United Kingdom", "44", 10, 10, True),
    "GD": ("Grenada", "1", 10, 10, False),
    "GE": ("Georgia", "995", 9, 9, True),
    "GG": ("Guernsey", "44", 10, 10, True),
    "GH": ("Ghana", "233", 9, 9, True),
    "GI": ("Gibraltar", "350", 8, 8, False),
    "GL": ("Greenland", "299", 6, 6, False),
    "GM": ("Gambia", "220", 7, 7, False),
    "GN": ("Guinea", "224", 9, 9, True),
    "GQ": ("Equatorial Guinea", "240", 9, 9, True),
    "GR": ("Greece", "30", 10, 10, True),
    "GT": ("Guatemala", "502", 8, 8, False),
    "GU": ("Guam", "1", 10, 10, False),
    "GW": ("Guinea-Bissau", "245", 7, 9, True),
    "GY": ("Guyana", "592", 7, 7, False),
    "HK": ("Hong Kong", "852", 8, 8, False),
    "HN": ("Honduras", "504", 8, 8, False),
    "HR": ("Croatia", "385", 8, 9, True),
    "HT": ("Haiti", "509", 8, 8, False),
    "HU": ("Hungary", "36", 8, 9, True),
    "ID": ("Indonesia", "62", 9, 12, True),
    "IE": ("Ireland", "353", 9, 9, True),
    "IL": ("Israel", "972", 8, 9, True),
    "IM": ("Isle of Man", "44", 10, 10, True),
    "IN": ("India", "91", 10, 10, True),
    "IO": ("British Indian Ocean Territory", "246", 7, 7, False),
    "IQ": ("Iraq", "964", 10, 10, True),
    "IR": ("Iran", "98", 10, 10, True),
    "IS": ("Iceland", "354", 7, 7, False),
    "IT": ("Italy", "39", 9, 11, True),
    "JE": ("Jersey", "44", 10, 10, True),
    "JM": ("Jamaica", "1", 10, 10, False),
    "JO": ("Jordan", "962", 9, 9, True),
    "JP": ("Japan", "81", 10, 10, True),
    "KE": ("Kenya", "254", 9, 9, True),
    "KG": ("Kyrgyzstan", "996", 9, 9, True),
    "KH": ("Cambodia", "855", 8, 9, True),
    "KI": ("Kiribati", "686", 8, 8, False),
    "KM": ("Comoros", "269", 7, 7, False),
    "KP": ("North Korea", "850", 8, 10, True),
    "KR": ("South Korea", "82", 9, 10, True),
    "KW": ("Kuwait", "965", 8, 8, False),
    "KY": ("Cayman Islands", "1", 10, 10, False),
    "KZ": ("Kazakhstan", "7", 10, 10, True),
    "LA": ("Laos", "856", 8, 10, True),
    "LB": ("Lebanon", "961", 7, 8, True),
    "LC": ("Saint Lucia", "1", 10, 10, False),
    "LI": ("Liechtenstein", "423", 7, 9, True),
    "LK": ("Sri Lanka", "94", 9, 9, True),
    "LR": ("Liberia", "231", 7, 9, True),
    "LS": ("Lesotho", "266", 8, 8, True),
    "LT": ("Lithuania", "370", 8, 8, True),
    "LU": ("Luxembourg", "352", 9, 9, True),
    "LV": ("Latvia", "371", 8, 8, False),
    "LY": ("Libya", "218", 9, 9, True),
    "MA": ("Morocco", "212", 9, 9, True),
    "MC": ("Monaco", "377", 8, 9, True),
    "MD": ("Moldova", "373", 8, 8, True),
    "ME": ("Montenegro", "382", 8, 8, True),
    "MG": ("Madagascar", "261", 9, 9, True),
    "MH": ("Marshall Islands", "692", 7, 7, False),
    "MK": ("North Macedonia", "389", 8, 8, True),
    "ML": ("Mali", "223", 8, 8, True),
    "MM": ("Myanmar", "95", 8, 10, True),
    "MN": ("Mongolia", "976", 8, 8, True),
    "MO": ("Macao", "853", 8, 8, False),
    "MP": ("Northern Mariana Islands", "1", 10, 10, False),
    "MQ": ("Martinique", "596", 9, 9, True),
    "MR": ("Mauritania", "222", 8, 8, True),
    "MS": ("Montserrat", "1", 10, 10, False),
    "MT": ("Malta", "356", 8, 8, False),
    "MU": ("Mauritius", "230", 8, 8, False),
    "MV": ("Maldives", "960", 7, 7, False),
    "MW": ("Malawi", "265", 9, 9, True),
    "MX": ("Mexico", "52", 10, 10, True),
    "MY": ("Malaysia", "60", 9, 10, True),
    "MZ": ("Mozambique", "258", 8, 9, False),
    "NA": ("Namibia", "264", 9, 9, True),
    "NC": ("New Caledonia", "687", 6, 6, False),
    "NE": ("Niger", "227", 8, 8, True),
    "NF": ("Norfolk Island", "672", 5, 6, False),
    "NG": ("Nigeria", "234", 10, 10, True),
    "NI": ("Nicaragua", "505", 8, 8, False),
    "NL": ("Netherlands", "31", 9, 9, True),
    "NO": ("Norway", "47", 8, 8, False),
    "NP": ("Nepal", "977", 10, 10, True),
    "NR": ("Nauru", "674", 7, 7, False),
    "NU": ("Niue", "683", 4, 4, False),
    "NZ": ("New Zealand", "64", 8, 10, True),
    "OM": ("Oman", "968", 8, 8, False),
    "PA": ("Panama", "507", 8, 8, False),
    "PE": ("Peru", "51", 9, 9, True),
    "PF": ("French Polynesia", "689", 8, 8, False),
    "PG": ("Papua New Guinea", "675", 7, 8, False),
    "PH": ("Philippines", "63", 10, 10, True),
    "PK": ("Pakistan", "92", 10, 10, True),
    "PL": ("Poland", "48", 9, 9, True),
    "PN": ("Pitcairn Islands", "64", 8, 9, True),
    "PR": ("Puerto Rico", "1", 10, 10, False),
    "PS": ("Palestine", "970", 9, 9, True),
    "PT": ("Portugal", "351", 9, 9, True),
    "PW": ("Palau", "680", 7, 7, False),
    "PY": ("Paraguay", "595", 9, 9, True),
    "QA": ("Qatar", "974", 8, 8, False),
    "RO": ("Romania", "40", 9, 9, True),
    "RS": ("Serbia", "381", 8, 9, True),
    "RU": ("Russia", "7", 10, 10, True),
    "RW": ("Rwanda", "250", 9, 9, True),
    "SA": ("Saudi Arabia", "966", 9, 9, True),
    "SB": ("Solomon Islands", "677", 7, 7, False),
    "SC": ("Seychelles", "248", 7, 7, False),
    "SD": ("Sudan", "249", 9, 9, True),
    "SE": ("Sweden", "46", 9, 9, True),
    "SG": ("Singapore", "65", 8, 8, False),
    "SI": ("Slovenia", "386", 8, 8, True),
    "SK": ("Slovakia", "421", 9, 9, True),
    "SL": ("Sierra Leone", "232", 8, 8, True),
    "SM": ("San Marino", "378", 6, 10, True),
    "SN": ("Senegal", "221", 9, 9, True),
    "SO": ("Somalia", "252", 8, 9, True),
    "SR": ("Suriname", "597", 6, 7, False),
    "SS": ("South Sudan", "211", 9, 9, True),
    "ST": ("São Tomé and Príncipe", "239", 7, 7, False),
    "SV": ("El Salvador", "503", 8, 8, False),
    "SX": ("Sint Maarten", "1", 10, 10, False),
    "SY": ("Syria", "963", 9, 9, True),
    "SZ": ("Eswatini", "268", 8, 8, False),
    "TC": ("Turks and Caicos", "1", 10, 10, False),
    "TD": ("Chad", "235", 8, 8, True),
    "TG": ("Togo", "228", 8, 8, True),
    "TH": ("Thailand", "66", 9, 9, True),
    "TJ": ("Tajikistan", "992", 9, 9, True),
    "TK": ("Tokelau", "690", 4, 5, False),
    "TL": ("Timor-Leste", "670", 8, 8, False),
    "TM": ("Turkmenistan", "993", 8, 8, True),
    "TN": ("Tunisia", "216", 8, 8, True),
    "TO": ("Tonga", "676", 5, 7, False),
    "TR": ("Türkiye", "90", 10, 10, True),
    "TT": ("Trinidad and Tobago", "1", 10, 10, False),
    "TV": ("Tuvalu", "688", 5, 6, False),
    "TW": ("Taiwan", "886", 9, 9, True),
    "TZ": ("Tanzania", "255", 9, 9, True),
    "UA": ("Ukraine", "380", 9, 9, True),
    "UG": ("Uganda", "256", 9, 9, True),
    "US": ("United States", "1", 10, 10, False),
    "UY": ("Uruguay", "598", 8, 8, True),
    "UZ": ("Uzbekistan", "998", 9, 9, True),
    "VA": ("Vatican City", "39", 6, 11, True),
    "VC": ("Saint Vincent and the Grenadines", "1", 10, 10, False),
    "VE": ("Venezuela", "58", 10, 10, True),
    "VG": ("British Virgin Islands", "1", 10, 10, False),
    "VI": ("U.S. Virgin Islands", "1", 10, 10, False),
    "VN": ("Vietnam", "84", 9, 10, True),
    "VU": ("Vanuatu", "678", 7, 7, False),
    "WF": ("Wallis and Futuna", "681", 6, 6, False),
    "WS": ("Samoa", "685", 5, 7, False),
    "XK": ("Kosovo", "383", 8, 8, True),
    "YE": ("Yemen", "967", 9, 9, True),
    "ZA": ("South Africa", "27", 9, 9, True),
    "ZM": ("Zambia", "260", 9, 9, True),
    "ZW": ("Zimbabwe", "263", 9, 9, True),
}

HEADLINES = {
    "MZ": ("Meticais", None),
    "ZA": ("Meticais", None),
    "LS": ("Maloti", None),
    "MW": ("Kwacha", None),
    "MU": ("Rupees", None),
    "NA": ("Dollars", None),
    "US": ("Meticais", "Dollars"),
    "ZM": ("Kwacha", None),
    "ZW": ("ZiG", None),
}

PLACEHOLDERS = {
    "MZ": "84 123 4567",
    "ZA": "82 123 4567",
    "LS": "58 123 456",
    "MW": "99 123 4567",
    "MU": "5 123 4567",
    "NA": "81 123 4567",
    "US": "(201) 555-0123",
    "ZM": "97 123 4567",
    "ZW": "77 123 4567",
    "CA": "(416) 555-0123",
    "GB": "7700 900123",
}


def norm_name(name: str) -> str:
    stem = Path(name).stem
    stem = unicodedata.normalize("NFKD", stem)
    stem = "".join(ch for ch in stem if not unicodedata.combining(ch))
    stem = stem.replace("’", "'").replace("`", "'")
    return re.sub(r"\s+", " ", stem.strip().lower())


def placeholder_for(iso2: str, max_digits: int) -> str:
    if iso2 in PLACEHOLDERS:
        return PLACEHOLDERS[iso2]
    if max_digits <= 6:
        return "123 456"[: max_digits + max_digits // 3]
    if max_digits == 7:
        return "123 4567"
    if max_digits == 8:
        return "12 345 678"
    if max_digits == 9:
        return "81 234 5678"
    if max_digits == 10:
        return "81 2345 6789"
    return "81 234 567 890"


def ts_escape(value: str) -> str:
    return value.replace("\\", "\\\\").replace("'", "\\'")


def main() -> None:
    if not ZIP_PATH.exists():
        raise SystemExit(f"Missing zip: {ZIP_PATH}")

    FLAGS_DIR.mkdir(parents=True, exist_ok=True)
    imported: dict[str, str] = {}

    with zipfile.ZipFile(ZIP_PATH) as zf:
        for info in zf.infolist():
            if info.is_dir() or not info.filename.lower().endswith(".png"):
                continue
            key = norm_name(Path(info.filename).name)
            if key in SKIP_FLAGS:
                continue
            iso2 = FLAG_ISO.get(key)
            if not iso2:
                print(f"unmapped flag: {info.filename!r} -> {key!r}")
                continue
            dest = FLAGS_DIR / f"{iso2.lower()}.png"
            dest.write_bytes(zf.read(info))
            imported[iso2] = dest.name

    missing_meta = sorted(set(imported) - set(META))
    missing_flag = sorted(set(META) - set(imported))
    if missing_meta:
        print("imported without dial meta:", ", ".join(missing_meta))
    if missing_flag:
        print("dial meta without flag (skipped):", ", ".join(missing_flag))

    countries = []
    for iso2, filename in sorted(imported.items()):
        if iso2 not in META:
            continue
        label, dial, min_d, max_d, strip0 = META[iso2]
        headline_in, headline_out = HEADLINES.get(iso2, ("Meticais", None))
        countries.append(
            {
                "iso2": iso2,
                "label": label,
                "dial": f"+{dial}",
                "dialDigits": dial,
                "minDigits": min_d,
                "maxDigits": max_d,
                "stripLeadingZero": strip0,
                "flag": f"/assets/flags/{filename}",
                "placeholder": placeholder_for(iso2, max_d),
                "headlineIn": headline_in,
                "headlineOut": headline_out,
            }
        )

    corridor = ["MZ", "ZA"]
    rest = sorted(
        [c["iso2"] for c in countries if c["iso2"] not in corridor],
        key=lambda iso: next(c["label"] for c in countries if c["iso2"] == iso),
    )
    order = [iso for iso in corridor if iso in imported] + rest

    by_iso = {c["iso2"]: c for c in countries}

    front_lines = [
        "/** Generated by scripts/importRoundWorldFlags.py — do not edit by hand. */",
        "",
        "export type WorldPhoneCountry = {",
        "  iso2: string",
        "  label: string",
        "  dial: string",
        "  minDigits: number",
        "  maxDigits: number",
        "  stripLeadingZero?: boolean",
        "  flag: string",
        "  placeholder: string",
        "  headlineIn: string",
        "  headlineOut?: string",
        "}",
        "",
        "export const WORLD_PHONE_COUNTRIES: Record<string, WorldPhoneCountry> = {",
    ]
    for iso2 in order:
        c = by_iso[iso2]
        extras = []
        if c["stripLeadingZero"]:
            extras.append("    stripLeadingZero: true,")
        if c["headlineOut"]:
            extras.append(f"    headlineOut: '{ts_escape(c['headlineOut'])}',")
        extra = ("\n" + "\n".join(extras) + "\n") if extras else "\n"
        front_lines.append(
            "  "
            + f"{iso2}: {{\n"
            + f"    iso2: '{iso2}',\n"
            + f"    label: '{ts_escape(c['label'])}',\n"
            + f"    dial: '{c['dial']}',\n"
            + f"    minDigits: {c['minDigits']},\n"
            + f"    maxDigits: {c['maxDigits']},\n"
            + f"    flag: '{c['flag']}',\n"
            + f"    placeholder: '{ts_escape(c['placeholder'])}',\n"
            + f"    headlineIn: '{ts_escape(c['headlineIn'])}',"
            + extra
            + "  },"
        )
    front_lines.append("}")
    front_lines.append("")
    front_lines.append(
        "export const WORLD_PHONE_ORDER: string[] = ["
        + ", ".join(f"'{iso}'" for iso in order)
        + "]"
    )
    front_lines.append("")
    FRONT_TS.write_text("\n".join(front_lines) + "\n")

    fn_rows = [
        {
            "iso2": c["iso2"],
            "dialDigits": c["dialDigits"],
            "minDigits": c["minDigits"],
            "maxDigits": c["maxDigits"],
        }
        for c in countries
    ]
    FN_TS.write_text(
        "/** Generated by scripts/importRoundWorldFlags.py — do not edit by hand. */\n\n"
        "export const WORLD_PHONE_E164 = "
        + json.dumps(fn_rows, indent=2)
        + " as const\n"
    )

    print(f"flags: {len(imported)}")
    print(f"signup countries: {len(countries)}")
    print(f"wrote {FRONT_TS.relative_to(ROOT)}")
    print(f"wrote {FN_TS.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
