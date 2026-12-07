// ISO 4217 currencies and ISO 3166-1 countries, written from the public standards: the seed of the
// shared dictionaries. Our ids are the ISO numeric codes, not ZenMoney's own ids
// (docs/protocol/unknowns.md).

export interface Currency {
  readonly code: string;
  readonly name: string;
  readonly symbol: string;
  readonly num: number;
}

export interface Country {
  readonly alpha2: string;
  readonly name: string;
  /** ISO 4217 code of today's main currency. */
  readonly currency: string;
  readonly num: number;
}

// code|numeric|name|symbol (empty symbol = the code). Active codes only; funds, metals and test
// codes are left out because no source publishes a RUB rate for them.
const currencyData = `AED|784|UAE Dirham|
AFN|971|Afghani|؋
ALL|008|Lek|
AMD|051|Armenian Dram|֏
ANG|532|Netherlands Antillean Guilder|
AOA|973|Kwanza|
ARS|032|Argentine Peso|
AUD|036|Australian Dollar|A$
AWG|533|Aruban Florin|
AZN|944|Azerbaijan Manat|₼
BAM|977|Convertible Mark|
BBD|052|Barbados Dollar|
BDT|050|Taka|৳
BGN|975|Bulgarian Lev|
BHD|048|Bahraini Dinar|
BIF|108|Burundi Franc|
BMD|060|Bermudian Dollar|
BND|096|Brunei Dollar|
BOB|068|Boliviano|
BRL|986|Brazilian Real|R$
BSD|044|Bahamian Dollar|
BTN|064|Ngultrum|
BWP|072|Pula|
BYN|933|Belarusian Ruble|
BZD|084|Belize Dollar|
CAD|124|Canadian Dollar|C$
CDF|976|Congolese Franc|
CHF|756|Swiss Franc|
CLP|152|Chilean Peso|
CNY|156|Yuan Renminbi|¥
COP|170|Colombian Peso|
CRC|188|Costa Rican Colon|₡
CUP|192|Cuban Peso|
CVE|132|Cabo Verde Escudo|
CZK|203|Czech Koruna|Kč
DJF|262|Djibouti Franc|
DKK|208|Danish Krone|kr
DOP|214|Dominican Peso|
DZD|012|Algerian Dinar|
EGP|818|Egyptian Pound|
ERN|232|Nakfa|
ETB|230|Ethiopian Birr|
EUR|978|Euro|€
FJD|242|Fiji Dollar|
FKP|238|Falkland Islands Pound|
GBP|826|Pound Sterling|£
GEL|981|Lari|₾
GHS|936|Ghana Cedi|
GIP|292|Gibraltar Pound|
GMD|270|Dalasi|
GNF|324|Guinean Franc|
GTQ|320|Quetzal|
GYD|328|Guyana Dollar|
HKD|344|Hong Kong Dollar|HK$
HNL|340|Lempira|
HTG|332|Gourde|
HUF|348|Forint|Ft
IDR|360|Rupiah|
ILS|376|New Israeli Sheqel|₪
INR|356|Indian Rupee|₹
IQD|368|Iraqi Dinar|
IRR|364|Iranian Rial|
ISK|352|Iceland Krona|
JMD|388|Jamaican Dollar|
JOD|400|Jordanian Dinar|
JPY|392|Yen|¥
KES|404|Kenyan Shilling|
KGS|417|Som|
KHR|116|Riel|
KMF|174|Comorian Franc|
KPW|408|North Korean Won|
KRW|410|Won|₩
KWD|414|Kuwaiti Dinar|
KYD|136|Cayman Islands Dollar|
KZT|398|Tenge|₸
LAK|418|Lao Kip|
LBP|422|Lebanese Pound|
LKR|144|Sri Lanka Rupee|
LRD|430|Liberian Dollar|
LSL|426|Loti|
LYD|434|Libyan Dinar|
MAD|504|Moroccan Dirham|
MDL|498|Moldovan Leu|
MGA|969|Malagasy Ariary|
MKD|807|Denar|
MMK|104|Kyat|
MNT|496|Tugrik|₮
MOP|446|Pataca|
MRU|929|Ouguiya|
MUR|480|Mauritius Rupee|
MVR|462|Rufiyaa|
MWK|454|Malawi Kwacha|
MXN|484|Mexican Peso|
MYR|458|Malaysian Ringgit|
MZN|943|Mozambique Metical|
NAD|516|Namibia Dollar|
NGN|566|Naira|₦
NIO|558|Cordoba Oro|
NOK|578|Norwegian Krone|
NPR|524|Nepalese Rupee|
NZD|554|New Zealand Dollar|NZ$
OMR|512|Rial Omani|
PAB|590|Balboa|
PEN|604|Sol|
PGK|598|Kina|
PHP|608|Philippine Peso|₱
PKR|586|Pakistan Rupee|
PLN|985|Zloty|zł
PYG|600|Guarani|₲
QAR|634|Qatari Rial|
RON|946|Romanian Leu|
RSD|941|Serbian Dinar|
RUB|643|Russian Ruble|₽
RWF|646|Rwanda Franc|
SAR|682|Saudi Riyal|
SBD|090|Solomon Islands Dollar|
SCR|690|Seychelles Rupee|
SDG|938|Sudanese Pound|
SEK|752|Swedish Krona|
SGD|702|Singapore Dollar|
SHP|654|Saint Helena Pound|
SLE|925|Leone|
SOS|706|Somali Shilling|
SRD|968|Surinam Dollar|
SSP|728|South Sudanese Pound|
STN|930|Dobra|
SYP|760|Syrian Pound|
SZL|748|Lilangeni|
THB|764|Baht|฿
TJS|972|Somoni|
TMT|934|Turkmenistan New Manat|
TND|788|Tunisian Dinar|
TOP|776|Pa'anga|
TRY|949|Turkish Lira|₺
TTD|780|Trinidad and Tobago Dollar|
TWD|901|New Taiwan Dollar|NT$
TZS|834|Tanzanian Shilling|
UAH|980|Hryvnia|₴
UGX|800|Uganda Shilling|
USD|840|US Dollar|$
UYU|858|Peso Uruguayo|
UZS|860|Uzbekistan Sum|
VES|928|Bolivar Soberano|
VND|704|Dong|₫
VUV|548|Vatu|
WST|882|Tala|
XAF|950|CFA Franc BEAC|
XCD|951|East Caribbean Dollar|
XOF|952|CFA Franc BCEAO|
XPF|953|CFP Franc|
YER|886|Yemeni Rial|
ZAR|710|Rand|
ZMW|967|Zambian Kwacha|
ZWG|924|Zimbabwe Gold|`;

// alpha-2|numeric|English short name|main currency. Antarctica has no currency and is left out.
const countryData = `AF|004|Afghanistan|AFN
AX|248|Aland Islands|EUR
AL|008|Albania|ALL
DZ|012|Algeria|DZD
AS|016|American Samoa|USD
AD|020|Andorra|EUR
AO|024|Angola|AOA
AI|660|Anguilla|XCD
AG|028|Antigua and Barbuda|XCD
AR|032|Argentina|ARS
AM|051|Armenia|AMD
AW|533|Aruba|AWG
AU|036|Australia|AUD
AT|040|Austria|EUR
AZ|031|Azerbaijan|AZN
BS|044|Bahamas|BSD
BH|048|Bahrain|BHD
BD|050|Bangladesh|BDT
BB|052|Barbados|BBD
BY|112|Belarus|BYN
BE|056|Belgium|EUR
BZ|084|Belize|BZD
BJ|204|Benin|XOF
BM|060|Bermuda|BMD
BT|064|Bhutan|BTN
BO|068|Bolivia|BOB
BQ|535|Bonaire, Sint Eustatius and Saba|USD
BA|070|Bosnia and Herzegovina|BAM
BW|072|Botswana|BWP
BV|074|Bouvet Island|NOK
BR|076|Brazil|BRL
IO|086|British Indian Ocean Territory|USD
BN|096|Brunei Darussalam|BND
BG|100|Bulgaria|EUR
BF|854|Burkina Faso|XOF
BI|108|Burundi|BIF
CV|132|Cabo Verde|CVE
KH|116|Cambodia|KHR
CM|120|Cameroon|XAF
CA|124|Canada|CAD
KY|136|Cayman Islands|KYD
CF|140|Central African Republic|XAF
TD|148|Chad|XAF
CL|152|Chile|CLP
CN|156|China|CNY
CX|162|Christmas Island|AUD
CC|166|Cocos (Keeling) Islands|AUD
CO|170|Colombia|COP
KM|174|Comoros|KMF
CG|178|Congo|XAF
CD|180|Congo, Democratic Republic of the|CDF
CK|184|Cook Islands|NZD
CR|188|Costa Rica|CRC
CI|384|Cote d'Ivoire|XOF
HR|191|Croatia|EUR
CU|192|Cuba|CUP
CW|531|Curacao|ANG
CY|196|Cyprus|EUR
CZ|203|Czechia|CZK
DK|208|Denmark|DKK
DJ|262|Djibouti|DJF
DM|212|Dominica|XCD
DO|214|Dominican Republic|DOP
EC|218|Ecuador|USD
EG|818|Egypt|EGP
SV|222|El Salvador|USD
GQ|226|Equatorial Guinea|XAF
ER|232|Eritrea|ERN
EE|233|Estonia|EUR
SZ|748|Eswatini|SZL
ET|231|Ethiopia|ETB
FK|238|Falkland Islands|FKP
FO|234|Faroe Islands|DKK
FJ|242|Fiji|FJD
FI|246|Finland|EUR
FR|250|France|EUR
GF|254|French Guiana|EUR
PF|258|French Polynesia|XPF
TF|260|French Southern Territories|EUR
GA|266|Gabon|XAF
GM|270|Gambia|GMD
GE|268|Georgia|GEL
DE|276|Germany|EUR
GH|288|Ghana|GHS
GI|292|Gibraltar|GIP
GR|300|Greece|EUR
GL|304|Greenland|DKK
GD|308|Grenada|XCD
GP|312|Guadeloupe|EUR
GU|316|Guam|USD
GT|320|Guatemala|GTQ
GG|831|Guernsey|GBP
GN|324|Guinea|GNF
GW|624|Guinea-Bissau|XOF
GY|328|Guyana|GYD
HT|332|Haiti|HTG
HM|334|Heard Island and McDonald Islands|AUD
VA|336|Holy See|EUR
HN|340|Honduras|HNL
HK|344|Hong Kong|HKD
HU|348|Hungary|HUF
IS|352|Iceland|ISK
IN|356|India|INR
ID|360|Indonesia|IDR
IR|364|Iran|IRR
IQ|368|Iraq|IQD
IE|372|Ireland|EUR
IM|833|Isle of Man|GBP
IL|376|Israel|ILS
IT|380|Italy|EUR
JM|388|Jamaica|JMD
JP|392|Japan|JPY
JE|832|Jersey|GBP
JO|400|Jordan|JOD
KZ|398|Kazakhstan|KZT
KE|404|Kenya|KES
KI|296|Kiribati|AUD
KP|408|North Korea|KPW
KR|410|South Korea|KRW
KW|414|Kuwait|KWD
KG|417|Kyrgyzstan|KGS
LA|418|Laos|LAK
LV|428|Latvia|EUR
LB|422|Lebanon|LBP
LS|426|Lesotho|LSL
LR|430|Liberia|LRD
LY|434|Libya|LYD
LI|438|Liechtenstein|CHF
LT|440|Lithuania|EUR
LU|442|Luxembourg|EUR
MO|446|Macao|MOP
MG|450|Madagascar|MGA
MW|454|Malawi|MWK
MY|458|Malaysia|MYR
MV|462|Maldives|MVR
ML|466|Mali|XOF
MT|470|Malta|EUR
MH|584|Marshall Islands|USD
MQ|474|Martinique|EUR
MR|478|Mauritania|MRU
MU|480|Mauritius|MUR
YT|175|Mayotte|EUR
MX|484|Mexico|MXN
FM|583|Micronesia|USD
MD|498|Moldova|MDL
MC|492|Monaco|EUR
MN|496|Mongolia|MNT
ME|499|Montenegro|EUR
MS|500|Montserrat|XCD
MA|504|Morocco|MAD
MZ|508|Mozambique|MZN
MM|104|Myanmar|MMK
NA|516|Namibia|NAD
NR|520|Nauru|AUD
NP|524|Nepal|NPR
NL|528|Netherlands|EUR
NC|540|New Caledonia|XPF
NZ|554|New Zealand|NZD
NI|558|Nicaragua|NIO
NE|562|Niger|XOF
NG|566|Nigeria|NGN
NU|570|Niue|NZD
NF|574|Norfolk Island|AUD
MK|807|North Macedonia|MKD
MP|580|Northern Mariana Islands|USD
NO|578|Norway|NOK
OM|512|Oman|OMR
PK|586|Pakistan|PKR
PW|585|Palau|USD
PS|275|Palestine|ILS
PA|591|Panama|PAB
PG|598|Papua New Guinea|PGK
PY|600|Paraguay|PYG
PE|604|Peru|PEN
PH|608|Philippines|PHP
PN|612|Pitcairn|NZD
PL|616|Poland|PLN
PT|620|Portugal|EUR
PR|630|Puerto Rico|USD
QA|634|Qatar|QAR
RE|638|Reunion|EUR
RO|642|Romania|RON
RU|643|Russia|RUB
RW|646|Rwanda|RWF
BL|652|Saint Barthelemy|EUR
SH|654|Saint Helena|SHP
KN|659|Saint Kitts and Nevis|XCD
LC|662|Saint Lucia|XCD
MF|663|Saint Martin (French part)|EUR
PM|666|Saint Pierre and Miquelon|EUR
VC|670|Saint Vincent and the Grenadines|XCD
WS|882|Samoa|WST
SM|674|San Marino|EUR
ST|678|Sao Tome and Principe|STN
SA|682|Saudi Arabia|SAR
SN|686|Senegal|XOF
RS|688|Serbia|RSD
SC|690|Seychelles|SCR
SL|694|Sierra Leone|SLE
SG|702|Singapore|SGD
SX|534|Sint Maarten (Dutch part)|ANG
SK|703|Slovakia|EUR
SI|705|Slovenia|EUR
SB|090|Solomon Islands|SBD
SO|706|Somalia|SOS
ZA|710|South Africa|ZAR
GS|239|South Georgia and the South Sandwich Islands|GBP
SS|728|South Sudan|SSP
ES|724|Spain|EUR
LK|144|Sri Lanka|LKR
SD|729|Sudan|SDG
SR|740|Suriname|SRD
SJ|744|Svalbard and Jan Mayen|NOK
SE|752|Sweden|SEK
CH|756|Switzerland|CHF
SY|760|Syria|SYP
TW|158|Taiwan|TWD
TJ|762|Tajikistan|TJS
TZ|834|Tanzania|TZS
TH|764|Thailand|THB
TL|626|Timor-Leste|USD
TG|768|Togo|XOF
TK|772|Tokelau|NZD
TO|776|Tonga|TOP
TT|780|Trinidad and Tobago|TTD
TN|788|Tunisia|TND
TR|792|Turkey|TRY
TM|795|Turkmenistan|TMT
TC|796|Turks and Caicos Islands|USD
TV|798|Tuvalu|AUD
UG|800|Uganda|UGX
UA|804|Ukraine|UAH
AE|784|United Arab Emirates|AED
GB|826|United Kingdom|GBP
US|840|United States|USD
UM|581|United States Minor Outlying Islands|USD
UY|858|Uruguay|UYU
UZ|860|Uzbekistan|UZS
VU|548|Vanuatu|VUV
VE|862|Venezuela|VES
VN|704|Viet Nam|VND
VG|092|Virgin Islands (British)|USD
VI|850|Virgin Islands (U.S.)|USD
WF|876|Wallis and Futuna|XPF
EH|732|Western Sahara|MAD
YE|887|Yemen|YER
ZM|894|Zambia|ZMW
ZW|716|Zimbabwe|ZWG`;

const rows = (data: string) => data.split("\n").map((line) => line.split("|"));

export const currencies: ReadonlyArray<Currency> = rows(currencyData).map(
  ([code = "", num = "", name = "", symbol = ""]) => ({
    code,
    num: Number.parseInt(num, 10),
    name,
    symbol: symbol === "" ? code : symbol,
  }),
);

export const countries: ReadonlyArray<Country> = rows(countryData).map(
  ([alpha2 = "", num = "", name = "", currency = ""]) => ({
    alpha2,
    num: Number.parseInt(num, 10),
    name,
    currency,
  }),
);

/** ccTLD: the alpha-2 code in lower case, except the United Kingdom's `uk`. */
export const domain = (country: Country): string =>
  country.alpha2 === "GB" ? "uk" : country.alpha2.toLowerCase();

/** The ISO numeric code of a currency code; undefined for a code that is not in the list. */
export const numericCode = (code: string): number | undefined =>
  currencies.find((currency) => currency.code === code)?.num;
