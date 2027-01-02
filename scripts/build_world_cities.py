#!/usr/bin/env python3
"""
Writes the list of cities outside Türkiye that the app downloads when somebody searches abroad, from GeoNames
(https://download.geonames.org/export/dump/, CC BY 4.0: the app has to name GeoNames).

    scripts/build_world_cities.py output.json [--limit 5000] [--from folder]

Files found in --from are used as they are (cities1000.txt or .zip, alternateNamesV2.zip, admin1CodesASCII.txt,
admin2Codes.txt, countryInfo.txt); the others are downloaded, about 220 MB.

The places Diyanet publishes tables for are always in the list, with the coordinates of scripts/data/
diyanet_places_abroad.json (5 decimals): the app's times equal Diyanet's only with those.

The output is {attribution, date, countries: [[code, name, Turkish name]], zones: [IANA name], regions: [name],
cities: [[name, Turkish name, country, latitude, longitude, height in metres, zone, region, local name?]]},
cities ordered by
population. country, zone and region are indexes into the tables. A Turkish name is "" when it is the same as the
name; region is -1 unless another city of the country has the same name. Of two cities with the same name and region
less than NEAR_KM apart only the larger is kept. The 9th field is there only when the name in the place's main
language, if that is written in Latin letters, differs from both other names after folding letters and case. Every
text is free of control and format characters and at most LONGEST characters long.
"""
import argparse
import io
import json
import math
import tempfile
import unicodedata
import urllib.request
import zipfile
from collections import Counter
from contextlib import contextmanager
from datetime import date
from pathlib import Path
from zoneinfo import available_timezones

SOURCE = "https://download.geonames.org/export/dump/"
OWN_LIST = {"TR"}
# Districts of a city, abandoned, destroyed and historical places
LEFT_OUT = {"PPLX", "PPLQ", "PPLW", "PPLH", "PPLCH"}
NEAR_KM = 15
DIYANET = Path(__file__).resolve().parent / "data/diyanet_places_abroad.json"
# Jerusalem is listed under Palestine
MOVED = {"281184": "PS"}
ENGLISH_COUNTRIES = {"PS": "Palestine"}
LONGEST = 100
LATIN = set("af az bs ca cs da de en es et fi fil fo fr ga hr ht hu id is it kl lb lt lv mg ms mt nb nl no pl pt ro rw "
            "sk sl so sq sv sw tk tl tr uz vi".split())
# Where the country's first language in countryInfo.txt is not the one spoken: by country, or country.region
MAIN_LANGUAGES = {"LU": "fr", "BE.BRU": "fr", "BE.WAL": "fr", "CH.FR": "fr", "CH.GE": "fr", "CH.JU": "fr",
                  "CH.NE": "fr", "CH.VD": "fr", "CH.VS": "fr", "CH.TI": "it"}

TURKISH_COUNTRIES = dict(pair.split("=") for pair in """
AD=Andorra;AE=Birleşik Arap Emirlikleri;AF=Afganistan;AG=Antigua ve Barbuda;AI=Anguilla;AL=Arnavutluk
AM=Ermenistan;AO=Angola;AQ=Antarktika;AR=Arjantin;AS=Amerikan Samoası;AT=Avusturya;AU=Avustralya;AW=Aruba
AX=Åland Adaları;AZ=Azerbaycan;BA=Bosna-Hersek;BB=Barbados;BD=Bangladeş;BE=Belçika;BF=Burkina Faso;BG=Bulgaristan
BH=Bahreyn;BI=Burundi;BJ=Benin;BL=Saint Barthélemy;BM=Bermuda;BN=Brunei;BO=Bolivya;BQ=Karayip Hollandası;BR=Brezilya
BS=Bahamalar;BT=Butan;BV=Bouvet Adası;BW=Botsvana;BY=Belarus;BZ=Belize;CA=Kanada;CC=Cocos Adaları
CD=Demokratik Kongo Cumhuriyeti;CF=Orta Afrika Cumhuriyeti;CG=Kongo Cumhuriyeti;CH=İsviçre;CI=Fildişi Sahili
CK=Cook Adaları;CL=Şili;CM=Kamerun;CN=Çin;CO=Kolombiya;CR=Kosta Rika;CU=Küba;CV=Yeşil Burun Adaları;CW=Curaçao
CX=Christmas Adası;CY=Kıbrıs;CZ=Çekya;DE=Almanya;DJ=Cibuti;DK=Danimarka;DM=Dominika;DO=Dominik Cumhuriyeti
DZ=Cezayir;EC=Ekvador;EE=Estonya;EG=Mısır;EH=Batı Sahra;ER=Eritre;ES=İspanya;ET=Etiyopya;FI=Finlandiya;FJ=Fiji
FK=Falkland Adaları;FM=Mikronezya;FO=Faroe Adaları;FR=Fransa;GA=Gabon;GB=Birleşik Krallık;GD=Grenada;GE=Gürcistan
GF=Fransız Guyanası;GG=Guernsey;GH=Gana;GI=Cebelitarık;GL=Grönland;GM=Gambiya;GN=Gine;GP=Guadeloupe
GQ=Ekvator Ginesi;GR=Yunanistan;GS=Güney Georgia ve Güney Sandwich Adaları;GT=Guatemala;GU=Guam;GW=Gine-Bissau
GY=Guyana;HK=Hong Kong;HM=Heard Adası ve McDonald Adaları;HN=Honduras;HR=Hırvatistan;HT=Haiti;HU=Macaristan
ID=Endonezya;IE=İrlanda;IL=İsrail;IM=Man Adası;IN=Hindistan;IO=Britanya Hint Okyanusu Toprakları;IQ=Irak;IR=İran
IS=İzlanda;IT=İtalya;JE=Jersey;JM=Jamaika;JO=Ürdün;JP=Japonya;KE=Kenya;KG=Kırgızistan;KH=Kamboçya;KI=Kiribati
KM=Komorlar;KN=Saint Kitts ve Nevis;KP=Kuzey Kore;KR=Güney Kore;KW=Kuveyt;KY=Cayman Adaları;KZ=Kazakistan;LA=Laos
LB=Lübnan;LC=Saint Lucia;LI=Lihtenştayn;LK=Sri Lanka;LR=Liberya;LS=Lesotho;LT=Litvanya;LU=Lüksemburg;LV=Letonya
LY=Libya;MA=Fas;MC=Monako;MD=Moldova;ME=Karadağ;MF=Saint Martin;MG=Madagaskar;MH=Marshall Adaları
MK=Kuzey Makedonya;ML=Mali;MM=Myanmar;MN=Moğolistan;MO=Makao;MP=Kuzey Mariana Adaları;MQ=Martinik;MR=Moritanya
MS=Montserrat;MT=Malta;MU=Mauritius;MV=Maldivler;MW=Malavi;MX=Meksika;MY=Malezya;MZ=Mozambik;NA=Namibya
NC=Yeni Kaledonya;NE=Nijer;NF=Norfolk Adası;NG=Nijerya;NI=Nikaragua;NL=Hollanda;NO=Norveç;NP=Nepal;NR=Nauru;NU=Niue
NZ=Yeni Zelanda;OM=Umman;PA=Panama;PE=Peru;PF=Fransız Polinezyası;PG=Papua Yeni Gine;PH=Filipinler;PK=Pakistan
PL=Polonya;PM=Saint Pierre ve Miquelon;PN=Pitcairn Adaları;PR=Porto Riko;PS=Filistin;PT=Portekiz;PW=Palau
PY=Paraguay;QA=Katar;RE=Réunion;RO=Romanya;RS=Sırbistan;RU=Rusya;RW=Ruanda;SA=Suudi Arabistan;SB=Solomon Adaları
SC=Seyşeller;SD=Sudan;SE=İsveç;SG=Singapur;SH=Saint Helena;SI=Slovenya;SJ=Svalbard ve Jan Mayen;SK=Slovakya
SL=Sierra Leone;SM=San Marino;SN=Senegal;SO=Somali;SR=Surinam;SS=Güney Sudan;ST=Sao Tome ve Principe;SV=El Salvador
SX=Sint Maarten;SY=Suriye;SZ=Esvatini;TC=Turks ve Caicos Adaları;TD=Çad;TF=Fransız Güney Toprakları;TG=Togo
TH=Tayland;TJ=Tacikistan;TK=Tokelau;TL=Doğu Timor;TM=Türkmenistan;TN=Tunus;TO=Tonga;TR=Türkiye
TT=Trinidad ve Tobago;TV=Tuvalu;TW=Tayvan;TZ=Tanzanya;UA=Ukrayna;UG=Uganda;UM=ABD Küçük Dış Adaları
US=Amerika Birleşik Devletleri;UY=Uruguay;UZ=Özbekistan;VA=Vatikan;VC=Saint Vincent ve Grenadinler;VE=Venezuela
VG=Britanya Virjin Adaları;VI=ABD Virjin Adaları;VN=Vietnam;VU=Vanuatu;WF=Wallis ve Futuna;WS=Samoa;XK=Kosova
YE=Yemen;YT=Mayotte;ZA=Güney Afrika;ZM=Zambiya;ZW=Zimbabve;CS=Sırbistan-Karadağ;AN=Hollanda Antilleri
""".strip().replace("\n", ";").split(";"))

# Settled Turkish names of well-known cities that GeoNames lacks or has otherwise: country:GeoNames name=Turkish name
TURKISH_CITIES = {(line[:2], pair.split("=")[0]): pair.split("=")[1] for line in """
GR:Thessaloníki=Selanik;Komotiní=Gümülcine;Xánthi=İskeçe;Athens=Atina;Alexandroupoli=Dedeağaç;Dráma=Drama
GR:Kavála=Kavala;Sérres=Serez;Ioánnina=Yanya;Piraeus=Pire;Pátra=Patras;Irákleion=Kandiye;Chaniá=Hanya
GR:Rethymno=Resmo;Rhodes=Rodos;Kos=İstanköy;Mytilene=Midilli;Chios=Sakız;Volos=Golos;Kozáni=Kozani
GR:Véroia=Karaferye;Flórina=Florina;Kastoria=Kesriye;Édessa=Vodina;Giannitsá=Yenice;Didymóteicho=Dimetoka
GR:Orestiáda=Orestiada;Tríkala=Tırhala;Trípoli=Tripoliçe;Kórinthos=Korint;Préveza=Preveze;Kateríni=Katerin
BG:Sofia=Sofya;Plovdiv=Filibe;Kardzhali=Kırcaali;Burgas=Burgaz;Ruse=Rusçuk;Stara Zagora=Eski Zağra
BG:Nova Zagora=Yeni Zağra;Pleven=Plevne;Sliven=İslimye;Dobrich=Hacıoğlu Pazarcık;Shumen=Şumnu
BG:Pazardzhik=Tatar Pazarcığı;Haskovo=Hasköy;Yambol=Yanbolu;Veliko Tŭrnovo=Tırnova;Silistra=Silistre
BG:Targovishte=Eski Cuma;Kyustendil=Köstendil;Gotse Delchev=Nevrokop;Krumovgrad=Koşukavak
BG:Ardino=Eğridere;Dzhebel=Cebel;Svilengrad=Cisr-i Mustafapaşa;Lovech=Lofça;Nikopol=Niğbolu;Samokov=Samakov
BG:Asenovgrad=Stanimaka;Karnobat=Karinabad;Aytos=Aydos
MK:Skopje=Üsküp;Bitola=Manastır;Tetovo=Kalkandelen;Ohrid=Ohri;Prilep=Pirlepe;Veles=Köprülü;Shtip=İştip
MK:Kumanovo=Kumanova;Strumica=Ustrumca;Kičevo=Kırçova;Resen=Resne;Kochani=Koçana;Radovis=Radoviş
MK:Gevgelija=Gevgeli
XK:Pristina=Priştine;Gjakovë=Yakova;Pejë=İpek;Mitrovicë=Mitroviça;Gjilan=Gilan;Ferizaj=Ferizovik;Mamuša=Mamuşa
XK:Vushtrri=Vıçıtırın
AL:Tirana=Tiran;Shkodër=İşkodra;Durrës=Draç;Vlorë=Avlonya;Korçë=Görice;Gjirokastër=Ergiri;Krujë=Akçahisar
BA:Sarajevo=Saraybosna;Banja Luka=Banaluka;Bihać=Bihaç
RS:Belgrade=Belgrad;Novi Pazar=Yeni Pazar;Niš=Niş;Smederevo=Semendire;Užice=Uziçe
ME:Ulcinj=Ülgün
HR:Osijek=Ösek
SI:Ljubljana=Lübliyana
RO:Bucharest=Bükreş;Constanţa=Köstence;Medgidia=Mecidiye;Mangalia=Mangalya;Tulcea=Tulça;Brăila=İbrail
RO:Galaţi=Kalas;Giurgiu=Yergöğü;Timişoara=Temeşvar
HU:Budapest=Budapeşte;Pécs=Peçuy;Eger=Eğri;Szigetvár=Zigetvar;Székesfehérvár=İstolni Belgrad;Esztergom=Estergon
CY:Nicosia=Lefkoşa;Limassol=Limasol;Larnaca=Larnaka;Paphos=Baf;Famagusta=Gazimağusa;Kyrenia=Girne
CY:Mórfou=Güzelyurt;Léfka=Lefke;Lefkónoiko=Geçitkale;Tríkomo=İskele
GE:Tbilisi=Tiflis;Batumi=Batum;Sokhumi=Sohum;Akhaltsikhe=Ahıska
AZ:Baku=Bakü;Ganja=Gence;Sumgayit=Sumgayıt;Naxçıvan=Nahçıvan;Sheki=Şeki;Lankaran=Lenkeran;Mingachevir=Mingeçevir
AZ:Shusha=Şuşa;Khankendi=Hankendi;Quba=Kuba;Shamakhi=Şamahı
AM:Yerevan=Erivan;Gyumri=Gümrü
RU:Moscow=Moskova;Saint Petersburg=Sankt Petersburg;Makhachkala=Mahaçkale;Grozny=Grozni;Nalchik=Nalçik
RU:Astrakhan=Astrahan;Cherkessk=Çerkessk
UA:Kyiv=Kiev;Simferopol=Akmescit;Bakhchysaray=Bahçesaray;Yevpatoriya=Gözleve;Feodosiya=Kefe;Kerch=Kerç
UA:Sevastopol=Sivastopol;Izmayil=İzmail;Bilhorod-Dnistrovskyi=Akkirman;Khotyn=Hotin;Kamyanets-Podilskyi=Kamaniçe
UZ:Tashkent=Taşkent;Samarkand=Semerkant;Bukhara=Buhara;Xiva=Hive;Andijon=Andican;Qo‘qon=Hokand;Qarshi=Karşı
UZ:Urganch=Ürgenç;Shahrisabz=Şehrisebz;Jizzax=Cizzak
KZ:Almaty=Almatı;Shymkent=Çimkent;Turkistan=Türkistan;Aktobe=Aktöbe;Karagandy=Karaganda;Qyzylorda=Kızılorda
KZ:Aktau=Aktav;Atyrau=Atırav
KG:Bishkek=Bişkek;Osh=Oş;Manas=Celalabad;Tokmok=Tokmak
TM:Ashgabat=Aşkabat;Daşoguz=Daşoğuz;Mary=Merv;Türkmenbaşy=Türkmenbaşı
TJ:Dushanbe=Duşanbe;Khujand=Hucend
AF:Kabul=Kabil;Herāt=Herat;Kandahār=Kandahar;Mazār-e Sharīf=Mezar-ı Şerif;Balkh=Belh;Ghazni=Gazne
AF:Jalālābād=Celalabad
IR:Tehran=Tahran;Tabriz=Tebriz;Isfahan=İsfahan;Mashhad=Meşhed;Shiraz=Şiraz;Qom=Kum;Orūmīyeh=Urmiye
IR:Ardabīl=Erdebil;Zanjan=Zencan;Hamadān=Hemedan;Kermanshah=Kirmanşah;Kerman=Kirman;Yazd=Yezd;Rasht=Reşt
IR:Khowy=Hoy;Marāgheh=Meraga;Qazvin=Kazvin;Kāshān=Kaşan;Neyshābūr=Nişabur;Marand=Merend;Salmās=Selmas
IQ:Baghdad=Bağdat;Mosul=Musul;Kirkuk=Kerkük;Basrah=Basra;Najaf=Necef;Karbala=Kerbela;Sulaymaniyah=Süleymaniye
IQ:Tall ‘Afar=Telafer;Dihok=Duhok;Sāmarrā’=Samarra;Al Fallūjah=Felluce;Tikrīt=Tikrit;Kufa=Kufe;Zaxo=Zaho
SY:Damascus=Şam;Aleppo=Halep;Homs=Humus;Ḩamāh=Hama;Latakia=Lazkiye;Ar Raqqah=Rakka;Deir ez-Zor=Deyrizor
SY:Idlib=İdlib;Al Ḩasakah=Haseke;Al Qāmishlī=Kamışlı;Manbij=Münbiç;I‘zāz=Azez;Al Bāb=Bab;Ţarţūs=Tartus
SY:Jarābulus=Cerablus;‘Afrīn=Afrin;Tadmur=Palmira
LB:Beirut=Beyrut;Tripoli=Trablusşam;Sidon=Sayda;Tyre=Sur
JO:Zarqa=Zerka;Irbid=İrbid;Aqaba=Akabe
PS:Jerusalem=Kudüs;Gaza=Gazze;Hebron=El Halil;Bethlehem=Beytüllahim;Jericho=Eriha;Khān Yūnis=Han Yunus
PS:Rafaḩ=Refah;Janīn=Cenin
IL:Haifa=Hayfa;Nazareth=Nasıra;Acre=Akka;Beersheba=Birüssebi
SA:Riyadh=Riyad;Jeddah=Cidde;Makkah=Mekke;Madinah=Medine;Ta’if=Taif;Tabuk=Tebük;Dammam=Demmam;Yanbu=Yenbu
YE:Sanaa=Sana
OM:Muscat=Maskat
AE:Abu Dhabi=Abu Dabi;Sharjah=Şarika
KW:Kuwait City=Kuveyt
EG:Cairo=Kahire;Alexandria=İskenderiye;Giza=Gize;Suez=Süveyş;Damietta=Dimyat;Aswān=Asvan;Luxor=Luksor
EG:Rosetta=Reşit
LY:Tripoli=Trablus;Benghazi=Bingazi;Misratah=Misrata;Darnah=Derne;Sabha=Sebha
TN:Tunis=Tunus;Sfax=Sfaks;Sousse=Susa;Kairouan=Kayrevan;Bizerte=Bizerta
DZ:Algiers=Cezayir;Oran=Vahran;Constantine=Konstantin;Tlemcen=Tlemsen
MA:Casablanca=Kazablanka;Marrakesh=Marakeş;Tangier=Tanca;Tétouan=Tetvan;Oujda=Vecde
SD:Khartoum=Hartum;Omdurman=Ümmü Derman;Suakin=Sevakin
SO:Mogadishu=Mogadişu
DJ:Djibouti=Cibuti
NL:The Hague=Lahey
BE:Brussels=Brüksel;Antwerp=Anvers;Brugge=Bruges
DE:Munich=Münih;Nuremberg=Nürnberg;Frankfurt am Main=Frankfurt
AT:Vienna=Viyana
CH:Geneva=Cenevre;Zürich=Zürih;Lausanne=Lozan
FR:Strasbourg=Strazburg;Marseille=Marsilya
IT:Rome=Roma;Venice=Venedik;Milan=Milano;Naples=Napoli;Florence=Floransa;Turin=Torino;Genoa=Cenova
ES:Barcelona=Barselona;Córdoba=Kurtuba;Granada=Gırnata
PT:Lisbon=Lizbon
GB:London=Londra
DK:Copenhagen=Kopenhag
SE:Stockholm=Stokholm
PL:Warsaw=Varşova;Kraków=Krakov
CZ:Prague=Prag
MD:Chisinau=Kişinev;Comrat=Komrat
PK:Islamabad=İslamabad;Karachi=Karaçi;Lahore=Lahor;Peshawar=Peşaver
IN:New Delhi=Yeni Delhi;Hyderabad=Haydarabad
BD:Dhaka=Dakka
CN:Kashgar=Kaşgar;Ürümqi=Urumçi;Shache=Yarkent;Turpan=Turfan;Yining=Gulca;Beijing=Pekin;Shanghai=Şanghay
MN:Ulan Bator=Ulan Batur
KR:Seoul=Seul
SG:Singapore=Singapur
MX:Mexico City=Meksiko
US:New York City=New York;Washington=Vaşington
ID:Jakarta=Cakarta
AU:Sydney=Sidney
""".strip().split("\n") for pair in line[3:].split(";")}


def fetch(name: str, folder: Path | None, downloads: Path) -> Path:
    if folder and (folder / name).is_file():
        return folder / name
    target = downloads / name
    print(f"downloading {name}")
    request = urllib.request.Request(SOURCE + name, headers={"User-Agent": "geonames-client"})
    with urllib.request.urlopen(request, timeout=120) as response, target.open("wb") as file:
        while block := response.read(1 << 20):
            file.write(block)
    return target


@contextmanager
def lines(path: Path):
    if path.suffix != ".zip":
        with path.open(encoding="utf-8", newline="\n") as file:
            yield file
        return
    # Read inside the archive, without unpacking it to disk
    with zipfile.ZipFile(path) as archive, archive.open(path.stem + ".txt") as member:
        yield io.TextIOWrapper(member, encoding="utf-8", newline="\n")


def rows(path: Path):
    with lines(path) as file:
        for line in file:
            if not line.startswith("#"):
                yield line.rstrip("\n").split("\t")


def other_names(path: Path, wanted: dict[str, str], languages: dict[str, str]) -> tuple[dict, dict]:
    """The Turkish name and the name in the place's main language, each by GeoNames id. The latter is the preferred
    one, or the only one there is when none is marked so."""
    turkish: dict[str, tuple[tuple, str]] = {}
    local: dict[str, tuple[int, str]] = {}
    unmarked: dict[str, set] = {}
    spoken = set(languages.values()) | {"tr"}
    with lines(path) as file:
        for line in file:
            fields = line.split("\t", 3)
            if len(fields) < 4 or fields[2] not in spoken or fields[1] not in wanted:
                continue
            key, place, language, name, preferred, short, colloquial, historic, _since, until = \
                line.rstrip("\n").split("\t")
            if colloquial == "1" or historic == "1" or until:
                continue
            name = name.strip()
            if language == "tr":
                # The preferred name; else not "... kenti", else one that differs from GeoNames' own (Cakarta, not
                # Jakarta), else the oldest entry
                rank = (preferred != "1", name.endswith((" kenti", " şehri")), name == wanted[place], int(key))
                if place not in turkish or rank < turkish[place][0]:
                    turkish[place] = (rank, name)
            latin = all("LATIN" in unicodedata.name(c, "") for c in name if c.isalpha())
            if language == languages.get(place) and latin:
                if preferred == "1":
                    if place not in local or int(key) < local[place][0]:
                        local[place] = (int(key), name)
                elif short != "1":
                    unmarked.setdefault(place, set()).add(name)
    only = {place: found.pop() for place, found in unmarked.items() if len(found) == 1}
    return ({place: name for place, (_, name) in turkish.items()},
            only | {place: name for place, (_, name) in local.items()})


def folded(name: str) -> str:
    letters = unicodedata.normalize("NFKD", name.casefold().translate(str.maketrans("ıøłđ", "iold")))
    return "".join(letter for letter in letters if letter.isalnum())


def plain(text: str) -> str:
    """Without control, format and unassigned characters (Unicode category C), spaces collapsed"""
    kept = "".join(" " if c.isspace() else c for c in text if c.isspace() or unicodedata.category(c)[0] != "C")
    kept = " ".join(kept.split())
    if len(kept) > LONGEST:
        raise SystemExit(f"text of {len(kept)} characters: {kept[:LONGEST]!r}")
    return kept


def apart(a: list[str], b: list[str]) -> float:
    """Kilometres between two rows of GeoNames"""
    first, second = math.radians(float(a[4])), math.radians(float(b[4]))
    turn = math.radians(float(b[5]) - float(a[5]))
    half = math.sin((second - first) / 2) ** 2 + math.cos(first) * math.cos(second) * math.sin(turn / 2) ** 2
    return 12742 * math.asin(math.sqrt(half))


def without_twins(places: list, fitted: dict) -> list:
    """Of the entries of one name and region that lie close together, the first (the largest) or Diyanet's stays"""
    kept, seen = [], {}
    for place in places:
        row = place[1]
        same = seen.setdefault((row[8], row[1].casefold(), row[10]), [])
        twin = next((i for i in same if apart(kept[i][1], row) <= NEAR_KM), None)
        if twin is not None and not (row[0] in fitted and kept[twin][1][0] in fitted):
            if row[0] in fitted:
                kept[twin] = place
            continue
        same.append(len(kept))
        kept.append(place)
    return kept


def index(table: list, seen: dict, key, value) -> int:
    if key not in seen:
        seen[key] = len(table)
        table.append(value)
    return seen[key]


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("output", type=Path)
    parser.add_argument("--limit", type=int, default=5000,
                        help="smallest population kept (default 5000; 1000 keeps all of cities1000)")
    parser.add_argument("--from", dest="folder", type=Path, help="folder with files downloaded before")
    args = parser.parse_args()

    with tempfile.TemporaryDirectory() as temporary:
        downloads = Path(temporary)
        cities_name = "cities1000.txt" if args.folder and (args.folder / "cities1000.txt").is_file() \
            else "cities1000.zip"
        # GeoNames id to [Diyanet id, GeoNames id, country, name, latitude, longitude, height, time zone]
        fitted = {str(place[1]): place for place in json.loads(DIYANET.read_text(encoding="utf-8"))["places"]}
        places, found_ids = [], set()
        for row in rows(fetch(cities_name, args.folder, downloads)):
            population = int(row[14] or 0)
            if row[0] in MOVED:
                # Without its region, which belongs to the country it is moved from
                row[8], row[10], row[11] = MOVED[row[0]], "", ""
            # cities1000 also has seats of administrative divisions below 1000 people: kept only without a limit.
            # Capitals, Diyanet's places and those with a Turkish name of ours are always kept.
            if row[0] in fitted:
                found_ids.add(row[0])
            elif row[8] in OWN_LIST or row[7] in LEFT_OUT or (row[8], row[1]) not in TURKISH_CITIES and \
                    args.limit > 1000 and population < args.limit and row[7] != "PPLC":
                continue
            places.append((population, row))
        # Diyanet's places that cities1000 does not have
        for place, (_, _, code, name, latitude, longitude, height, zone) in fitted.items():
            if place not in found_ids:
                row = [place, name, "", "", str(latitude), str(longitude), "P", "PPL", code, "", "", "", "", "",
                       "0", str(height), str(height), zone]
                places.append((0, row))
        places.sort(key=lambda place: (-place[0], place[1][1], int(place[1][0])))
        places = without_twins(places, fitted)

        # Country code to its English name and first language
        countries = {row[0]: (row[4], row[15].split(",")[0].split("-")[0])
                     for row in rows(fetch("countryInfo.txt", args.folder, downloads))}
        regions = {row[0]: (row[1], row[3])
                   for row in rows(fetch("admin1CodesASCII.txt", args.folder, downloads))}
        districts = {row[0]: row[1] for row in rows(fetch("admin2Codes.txt", args.folder, downloads))}
        # GeoNames id to its own name, for every entry that may get a Turkish one
        wanted = {row[0]: row[1] for _, row in places}
        wanted |= {place: name for name, place in regions.values()}
        languages = {}
        for _, row in places:
            language = MAIN_LANGUAGES.get(f"{row[8]}.{row[10]}") or MAIN_LANGUAGES.get(row[8]) \
                or countries.get(row[8], ("", ""))[1]
            if language in LATIN:
                languages[row[0]] = language
        turkish, local_names = other_names(fetch("alternateNamesV2.zip", args.folder, downloads), wanted, languages)

    # The table's names go to the largest city of that name in the country
    own, used = {}, set()
    for _, row in places:
        key = (row[8], row[1])
        if key in TURKISH_CITIES and key not in used:
            own[row[0]] = TURKISH_CITIES[key]
            used.add(key)
    if missing := sorted(TURKISH_CITIES.keys() - used):
        print("no city for the Turkish names of:", missing)
    turkish |= own

    def other_name(place: str, name: str) -> str:
        found = turkish.get(place, name)
        return "" if found == name else found

    # A name is ambiguous when it repeats in the country, in either language
    names = Counter((row[8], row[1].casefold()) for _, row in places)
    local = Counter((row[8], turkish.get(row[0], row[1]).casefold()) for _, row in places)

    # Where the region does not tell two cities apart, the district in it may
    twins: dict[tuple, list] = {}
    for _, row in places:
        twins.setdefault((row[8], row[1].casefold(), row[10]), []).append(row)
    district_of = {}
    for group in twins.values():
        found = [districts.get(f"{row[8]}.{row[10]}.{row[11]}", "") for row in group]
        counts = Counter(found)
        if len(group) > 1:
            district_of |= {row[0]: name for row, name in zip(group, found) if name and counts[name] == 1}

    zones_known = available_timezones()
    country_table, zone_table, region_table = [], [], []
    country_seen, zone_seen, region_seen = {}, {}, {}
    cities = []
    for _, row in places:
        place, name, code, zone = row[0], row[1], row[8], row[17]
        if zone not in zones_known:
            raise SystemExit(f"{name} ({place}): unknown time zone {zone!r}")
        if place in fitted:
            latitude, longitude = fitted[place][4], fitted[place][5]
        else:
            latitude, longitude = round(float(row[4]), 3), round(float(row[5]), 3)
        if not (-90 <= latitude <= 90 and -180 <= longitude <= 180) or latitude == longitude == 0:
            raise SystemExit(f"{name} ({place}): bad coordinates {row[4]!r} {row[5]!r}")
        height = int(row[15] or row[16])
        # -9999: the elevation model has no data there (sea)
        if height == -9999:
            height = 0

        english = ENGLISH_COUNTRIES.get(code, countries.get(code, (code, ""))[0])
        local_country = TURKISH_COUNTRIES.get(code, english)
        country = index(country_table, country_seen, code,
                        [code, plain(english), "" if local_country == english else plain(local_country)])
        region = -1
        ambiguous = names[code, name.casefold()] > 1 or local[code, turkish.get(place, name).casefold()] > 1
        found = regions.get(f"{code}.{row[10]}")
        if ambiguous and found:
            region_name = turkish.get(found[1], found[0])
            if district := district_of.get(place):
                region_name = f"{district}, {region_name}"
            region_name = plain(region_name)
            region = index(region_table, region_seen, region_name, region_name)
        city = [plain(name), plain(other_name(place, name)), country, latitude, longitude, height,
                index(zone_table, zone_seen, zone, zone), region]
        if not city[0]:
            raise SystemExit(f"{place}: no name")
        spoken = plain(local_names.get(place, ""))
        if spoken and folded(spoken) not in {folded(city[0]), folded(city[1])}:
            city.append(spoken)
        cities.append(city)

    def dump(value) -> str:
        return json.dumps(value, ensure_ascii=False, separators=(",", ":"))

    head = {"attribution": "GeoNames (https://www.geonames.org), CC BY 4.0", "date": date.today().isoformat(),
            "countries": country_table, "zones": zone_table, "regions": region_table}
    args.output.write_text(dump(head)[:-1] + ',"cities":[\n' + ",\n".join(map(dump, cities)) + "\n]}\n",
                           encoding="utf-8")
    print(f"{len(cities)} cities, {len(country_table)} countries, {len(zone_table)} zones, "
          f"{len(region_table)} regions, {args.output.stat().st_size} bytes")


if __name__ == "__main__":
    main()
