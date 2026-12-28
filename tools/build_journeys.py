#!/usr/bin/env python3
"""Emit public/data/journeys.json — prominent biblical journeys.

Itinerary facts (stops, dates, refs, coordinates) adapted from the Biblical
Atlas public data file (https://biblical-atlas.geiser.cloud/data.json,
GeiserX/biblical-atlas, GPL-3.0 — see README). English titles, ledes, refs
and names are our own. Coordinates are OpenBible lat/lon projected with the
same Mercator as the basemap.
"""
import json, math, os, re, unicodedata, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
CACHE = os.path.join(HERE, '.atlas-cache', 'data.json')
ATLAS_URL = 'https://biblical-atlas.geiser.cloud/data.json'

# -- map projection (kept in step with build_basemap.py) -------------------
WEST, EAST, SOUTH, NORTH = -12, 80, 4, 50
MAP_W = 1600
def _merc(lat):
    return math.log(math.tan(math.pi / 4 + math.radians(lat) / 2))
R = MAP_W / math.radians(EAST - WEST)
TOP = R * _merc(NORTH)
MAP_H = round(TOP - R * _merc(SOUTH))
def project(lat, lon):
    return (round(R * math.radians(lon - WEST), 1), round(TOP - R * _merc(lat), 1))

# -- curated journeys: atlas id -> (English title, lede or None) -----------
JOURNEYS = {
    # Patriarchs
    'abrahan-de-ur-a-haran': ('Ur to Haran', 'Terah takes Abram, Sarai and Lot north from Ur of the Chaldeans and settles in Haran.'),
    'abrahan-de-haran-a-canaan': ('Haran to Canaan', 'Called by God, Abram leaves Haran at seventy-five, travels down to Shechem and on to the Negev.'),
    'abrahan-en-egipto': ('Abram down to Egypt', 'Famine drives Abram and Sarai into Egypt; Pharaoh returns them with flocks and trouble.'),
    'huida-de-agar': ('Hagar flees to the wilderness', 'Hagar runs from Sarai toward Shur; the angel sends her back with a promise.'),
    'expulsion-de-agar-e-ismael': ('Hagar and Ishmael sent away', 'Hagar and her son wander in the desert of Beersheba until God opens her eyes.'),
    'rescate-de-lot': ('The rescue of Lot', 'Abram pursues the four kings all the way to Dan and Damascus to bring Lot home.'),
    'huida-de-lot': ('Lot escapes to the mountains', 'Lot, his wife and daughters flee Sodom for Zoar, then hide in the hills above it.'),
    'abrahan-a-moria': ('Abraham takes Isaac to Moriah', 'A three-day walk from Beersheba to the mountain where God provides the ram.'),
    'rebeca-a-canaan': ('Rebekah travels to marry Isaac', 'Abraham’s servant brings Rebekah from Haran back to the Negev.'),
    'jacob-a-haran': ('Jacob flees to Haran', 'Running from Esau, Jacob dreams at Bethel and finds Rachel at the well of Haran.'),
    'vuelta-de-jacob': ('Jacob returns to Canaan', 'With four wives and eleven sons, Jacob slips away from Laban, meets Esau, and settles at Shechem.'),
    'esau-a-seir': ('Esau moves to Seir', 'Esau takes his household east into the hill country of Edom.'),
    'jose-a-egipto': ('Joseph, from Hebron to Egypt', 'Sent to check on his brothers, Joseph is sold at Dothan and carried to Potiphar’s house.'),
    'jacob-a-egipto': ('Jacob’s family moves to Egypt', 'Jacob brings the whole household to Goshen — and sees Joseph’s face again.'),
    'los-simeonitas-van-a-guedor': ('The Simeonites go to Gedor', 'Simeonite families seek pasture east and drive out the Hamites at Gedor.'),
    # Exodus
    'huida-de-moises-a-madian': ('Moses flees to Midian', 'Moses crosses the Sinai desert to a well in Midian and a shepherd’s life.'),
    'vuelta-de-moises-a-egipto': ('Moses returns to Egypt', 'From Horeb’s burning bush, Moses carries the staff of God back to Goshen.'),
    'de-egipto-al-sinai': ('Egypt to Mount Sinai', 'The Exodus: Rameses to the Red Sea, Marah, Elim, and the plain before Sinai.'),
    'del-sinai-a-cades': ('Sinai to Kadesh', 'Israel leaves the mountain of God for Paran — and the edge of the promised land.'),
    'viaje-de-los-doce-espias': ('The twelve spies survey Canaan', 'Forty days up through the Negev and Hebron to the grapes of Eshcol.'),
    'treinta-y-ocho-anos-en-el-desierto': ('Thirty-eight years in the desert', 'The long wandering: camp after camp between Kadesh and the Arabah.'),
    'de-cades-a-las-llanuras-de-moab': ('Kadesh to the plains of Moab', 'Refused passage by Edom, Israel circles south and east to stand opposite Jericho.'),
    'moises-sube-al-nebo': ('Moses climbs Mount Nebo', 'From the plains of Moab, Moses goes up to Pisgah’s summit to see the land he will not enter.'),
    'viaje-de-balaam': ('Balaam’s journey to Moab', 'Balaam rides to Balak — by way of a talking donkey — and blesses Israel three times.'),
    'finehas-va-a-galaad': ('Phinehas goes to Gilead', 'Phinehas and the chiefs confront the altar at the Jordan — and avert a civil war.'),
    # Conquest & Judges
    'los-espias-de-jerico': ('The two spies to Jericho', 'From Shittim to Rahab’s rooftop and back — with a scarlet cord for a promise.'),
    'campana-central-de-josue': ('Joshua’s central campaign', 'Jordan, Jericho, Ai, Gibeon — the heartland falls.'),
    'campana-del-sur-de-josue': ('Joshua’s southern campaign', 'Five kings flee to Makkedah; Joshua sweeps the hill country to Debir and Kadesh-barnea.'),
    'campana-del-norte-de-josue': ('Joshua’s northern campaign', 'The kings of the north mass at Merom — and are scattered.'),
    'juda-y-simeon-contra-los-cananeos': ('Judah and Simeon against the Canaanites', 'The tribe of Judah takes Bezek, Jerusalem’s environs, Hebron and Debir.'),
    'los-12000-contra-jabes-galaad': ('The campaign against Jabesh-gilead', 'After Gibeah’s civil war, twelve thousand men cross the Jordan against Jabesh.'),
    'barac-contra-sisara': ('Barak against Sisera', 'Barak and Deborah march on Mount Tabor; Sisera’s chariots sink in the Kishon.'),
    'campana-de-gedeon': ('Gideon against Midian', 'Three hundred men with trumpets and jars rout the Midianite horde to the fords of the Jordan.'),
    'campana-de-jefte': ('Jephthah against Ammon', 'Jephthah strikes the Ammonites from Aroer to Minnith — and keeps a terrible vow.'),
    'jonatan-levita-de-belen-a-dan': ('A Levite finds a shrine at Dan', 'A wandering Levite is hired at Micah’s house, then carried off north by the Danites.'),
    'noemi-vuelve-a-belen': ('Naomi and Ruth return to Bethlehem', 'Two widows walk up out of Moab as the barley harvest begins.'),
    'el-arca-en-filistea': ('The ark in Philistia', 'Captured at Aphek, the ark tours Ashdod, Gath and Ekron — bringing ruin until it is sent home on a cart.'),
    'recorrido-de-samuel': ('Samuel’s annual circuit', 'Year by year Samuel judges Israel round Bethel, Gilgal, Mizpah and home to Ramah.'),
    # Saul & David
    'saul-busca-los-burros': ('Saul searches for the donkeys', 'Saul crosses Benjamin and Ephraim looking for strays — and finds a crown instead.'),
    'saul-libra-jabes-galaad': ('Saul rescues Jabesh-gilead', 'Saul marches overnight from Bezek and scatters the Ammonites before dawn.'),
    'david-va-al-valle-de-ela': ('David to the Valley of Elah', 'With bread for his brothers, David walks into the standoff with Goliath.'),
    'huida-de-david': ('David flees from Saul', 'Nob, Gath, Adullam, Mizpah, Keilah, Maon, En-gedi — years on the run through Judah’s wilderness.'),
    'saul-persigue-a-david-en-maon-y-en-guedi': ('Saul pursues David at Maon and En-gedi', 'Saul corners David among the rocks — twice — and twice David spares him.'),
    'david-persigue-a-los-amalequitas': ('David pursues the Amalekites', 'From a burned Ziklag, David chases the raiders past the brook Besor.'),
    'saul-consulta-en-en-dor': ('Saul consults the medium at En-dor', 'The night before Gilboa, Saul slips through Philistine lines to Endor.'),
    'david-sube-a-hebron': ('David goes up to Hebron', 'Anointed over Judah, David brings his family and his men up to Hebron.'),
    'abner-lleva-a-mical-a-hebron': ('Abner brings Michal to Hebron', 'Abner escorts Michal to David — then rides back to a dagger in the gateway.'),
    'david-toma-jerusalen': ('David takes Jerusalem', 'From Hebron, David captures the Jebusite stronghold and makes it his city.'),
    'david-sube-el-arca-a-jerusalen': ('Bringing the ark to Jerusalem', 'After the first attempt ends at Perez-uzzah, the ark comes up the right way — with David dancing before it.'),
    'censo-de-david': ('Joab’s census of Israel', 'Nine months and twenty days of counting swords, from Aroer to Dan and Beersheba.'),
    'rebelion-de-absalon': ('Absalom’s rebellion', 'Absalom steals hearts at Hebron; David flees over the Kidron to Mahanaim — and returns alone.'),
    'salomon-va-a-gabaon': ('Solomon at Gibeon', 'Solomon sacrifices at the great high place and dreams of wisdom.'),
    'la-reina-de-saba': ('The Queen of Sheba visits Solomon', 'A camel train of gold and spices comes up from Arabia to test Solomon’s wisdom.'),
    'huida-de-jeroboan-a-egipto': ('Jeroboam flees to Egypt', 'Marked for kingship, Jeroboam escapes Solomon’s sword to Shishak’s court.'),
    # Divided kingdom & prophets
    'elias-se-esconde-en-kerit-y-sarepta': ('Elijah hides at Cherith and Zarephath', 'Fed by ravens east of the Jordan, then by a widow’s last flour at Zarephath.'),
    'elias-vuelve-ante-acab': ('Elijah returns to Ahab', 'Elijah faces the king on Carmel, then outruns his chariot to Jezreel.'),
    'elias-huye-al-horeb': ('Elijah flees to Horeb', 'A day into the desert under a broom tree, then forty days to the mountain of God.'),
    'ultimo-viaje-de-elias': ('Elijah’s last journey', 'Gilgal, Bethel, Jericho, the Jordan — then the whirlwind.'),
    'eliseo-vuelve-del-jordan': ('Elisha returns from the Jordan', 'Elisha parts the river and walks back the way Elijah came.'),
    'naaman-va-a-israel': ('Naaman comes to Israel', 'A Syrian commander brings silver and leprosy to Samaria — and leaves skin like a child’s.'),
    'viaje-de-jonas': ('Jonah’s flight', 'Jonah boards ship for Tarshish, the opposite of Nineveh — and the storm says otherwise.'),
    'josias-sale-contra-neko': ('Josiah rides out against Necho', 'Josiah meets Pharaoh Necho at Megiddo — and dies of his wounds.'),
    'amos-a-betel': ('Amos prophesies at Bethel', 'A shepherd from Tekoa preaches judgment in the king’s own sanctuary.'),
    'campana-de-tiglat-pileser-iii': ('Tiglath-pileser III against Damascus and Israel', 'Assyria swallows Galilee and Gilead — the first deportations begin.'),
    'destierro-de-israel-en-740': ('Israel exiled to Assyria, 740 BC', 'Samaria falls; the northern tribes are marched to Halah and the cities of the Medes.'),
    'campana-de-senaquerib-contra-juda': ('Sennacherib against Judah', 'The Assyrian king takes Lachish and rings Jerusalem — then loses 185,000 men in a night.'),
    'manases-llevado-a-babilonia': ('Manasseh taken to Babylon', 'The worst king of Judah goes to Babylon in chains — and comes home repentant.'),
    # Exile & return
    'neko-sube-al-eufrates': ('Necho marches to the Euphrates', 'Pharaoh Necho takes his army north to aid Assyria — through Judah’s pass at Megiddo.'),
    'daniel-a-babilonia': ('Daniel taken to Babylon', 'In the first siege, Daniel and his friends go down to Babylon with the temple vessels.'),
    'joaquin-llevado-a-babilonia': ('Jehoiachin taken to Babylon', 'The eighteen-year-old king surrenders Jerusalem and is carried off with the craftsmen.'),
    'nabucodonosor-contra-jerusalen-617': ('Nebuchadnezzar against Jerusalem, 617', 'The Babylonian army comes up and takes the city without a fight.'),
    'huida-de-sedequias': ('Zedekiah’s flight', 'Zedekiah slips the siege by night — and is caught on the plains of Jericho.'),
    'jeremias-liberado-en-rama': ('Jeremiah freed at Ramah', 'Chained among the captives, Jeremiah is released and chooses Gedaliah’s ruined land.'),
    'nebuzaradan-lleva-a-juda-al-destierro': ('Judah carried into exile', 'The walls burn; the survivors march to Riblah and Babylon.'),
    'el-resto-huye-a-egipto': ('The remnant flees to Egypt', 'Against Jeremiah’s warning, Johanan leads everyone left down to Tahpanhes.'),
    'regreso-con-zorobabel': ('The return with Zerubbabel', 'Cyrus frees the exiles; nearly fifty thousand walk the four months home to rebuild.'),
    'regreso-de-esdras': ('Ezra’s return', 'Ezra brings the second wave up from Babylon with silver, scrolls and fasting.'),
    'nehemias-a-jerusalen': ('Nehemiah goes to Jerusalem', 'The cupbearer leaves Susa to rebuild the walls in fifty-two days.'),
    # Life of Jesus
    'viaje-de-maria-a-judea': ('Mary visits Elizabeth', 'Mary hurries to a town in Judah’s hills — and John leaps in the womb.'),
    'de-nazaret-a-belen': ('Nazareth to Bethlehem for the census', 'Joseph and Mary travel the long road south in her last days of waiting.'),
    'los-astrologos-de-oriente': ('The Magi, from the East to Bethlehem', 'Following the star from Babylon’s plain, the astrologers reach the child — and go home another way.'),
    'huida-de-la-familia-a-egipto': ('The flight to Egypt', 'Joseph rises in the night and carries the child beyond Herod’s reach.'),
    'vuelta-de-egipto-a-nazaret': ('Egypt back to Nazareth', 'After Herod dies, the family returns — quietly, to Galilee.'),
    'pascua-de-jesus-a-los-12': ('The Passover when Jesus was twelve', 'The family’s yearly pilgrimage — and three lost days in the temple.'),
    'ministerio-de-juan-el-bautista': ('John the Baptist’s ministry', 'John preaches along the Jordan from Bethany to Aenon until Herod’s prison.'),
    'del-jordan-a-cana': ('From the baptism to Cana', 'From the Jordan wilderness Jesus gathers his first disciples toward Cana.'),
    'de-judea-a-galilea-por-samaria': ('Judea to Galilee through Samaria', 'Jesus takes the road most Jews avoid — and stops at Jacob’s well.'),
    'gira-por-galilea-con-los-cuatro': ('First tour of Galilee', 'With Peter, Andrew, James and John, Jesus preaches round the lake.'),
    'gira-por-galilea-con-los-doce': ('Second tour of Galilee', 'The twelve accompany Jesus through the cities and villages.'),
    'gira-por-galilea-y-envio-de-los-doce': ('Third tour — the twelve sent out', 'Jesus sends the apostles two by two through the towns.'),
    'travesia-a-gadara': ('Crossing to the land of the Gadarenes', 'Through a storm to the other shore — and a legion of demons.'),
    'retiro-a-betsaida': ('The retreat to Bethsaida', 'After feeding the five thousand, Jesus withdraws across the lake.'),
    'por-fenicia-y-la-decapolis': ('Through Phoenicia and the Decapolis', 'North to Tyre and Sidon, then down through the ten cities.'),
    'hacia-cesarea-de-filipo': ('To Caesarea Philippi and back', 'At the foot of Hermon, Peter says who Jesus is.'),
    'subida-a-la-fiesta-de-los-tabernaculos': ('Up to the Feast of Tabernacles', 'Jesus goes up to Jerusalem quietly, then teaches openly.'),
    'de-los-tabernaculos-a-la-dedicacion': ('Ministry in Judea to the Dedication', 'From the Tabernacles feast through the feast of Dedication.'),
    'por-perea-hasta-efrain': ('Through Perea, Bethany and Ephraim', 'Raising Lazarus, then withdrawing to the desert town of Ephraim.'),
    'ultima-subida-a-jerusalen': ('The last climb to Jerusalem', 'Through Jericho — with Zacchaeus and blind Bartimaeus — up to Bethany for the last week.'),
    'ultima-semana': ('The last week — Bethany to Golgotha', 'Triumphal entry, temple, Olivet, upper room, Gethsemane, Golgotha.'),
    'viaje-a-emaus': ('The road to Emmaus', 'Two disciples walk seven miles with a stranger — and know him at the breaking of bread.'),
    'los-apostoles-en-galilea': ('The apostles back to Galilee', 'Seven fish, 153 fish, and a breakfast of restoration.'),
    # Early church
    'regreso-del-funcionario-etiope': ('The Ethiopian official returns home', 'Baptised on the Gaza road, the treasurer goes on his way rejoicing — to Africa.'),
    'viajes-de-felipe': ('Philip, Samaria to Caesarea', 'From revival in Samaria to the desert road, then the coast to Caesarea.'),
    'pedro-de-lida-a-cesarea': ('Peter in Lydda, Joppa and Caesarea', 'Aeneas walks, Tabitha rises, and a Roman centurion hears the good news.'),
    'pedro-y-juan-a-samaria': ('Peter and John in Samaria', 'The apostles visit the Samaritan believers and preach back through the villages.'),
    'primeros-anos-de-pablo': ('Damascus to Antioch: Paul’s early years', 'Converted on the Damascus road, hidden in Arabia, guest at Antioch — the making of the apostle.'),
    'bernabe-a-antioquia-y-tarso': ('Barnabas finds Saul at Tarsus', 'Barnabas brings Saul back to Antioch, where disciples are first called Christians.'),
    'visita-a-jerusalen-49': ('The Jerusalem visit of 49', 'Paul and Barnabas carry the circumcision question to the apostles and elders.'),
    'primer-viaje': ('The first missionary journey', 'Antioch to Cyprus and the Galatian cities — and back, appointing elders.'),
    'bernabe-y-marcos-a-chipre': ('Barnabas and Mark to Cyprus', 'After the sharp disagreement, Barnabas takes Mark home to Cyprus.'),
    'segundo-viaje': ('The second missionary journey', 'Overland through Galatia, across to Macedonia, down to Corinth and Ephesus — the gospel reaches Europe.'),
    'timoteo-de-berea-a-corinto': ('Timothy, from Berea to Corinth', 'Timothy slips through Thessalonica and Berea to rejoin Paul.'),
    'tercer-viaje': ('The third missionary journey', 'Back through Galatia to Ephesus for three years, then Macedonia, Greece and the long walk to Jerusalem.'),
    'apolos-de-efeso-a-corinto': ('Apollos, Ephesus to Corinth', 'Taught the rest of the story by Priscilla and Aquila, Apollos waters in Corinth.'),
    'tito-y-la-colecta-de-corinto': ('Titus and the Corinth collection', 'Titus shuttles between Corinth and Macedonia carrying Paul’s letter and the relief fund.'),
    'febe-a-roma': ('Phoebe carries Romans', 'A deaconess of Cenchreae carries Paul’s greatest letter to Rome.'),
    'custodia-en-cesarea': ('Arrested — Jerusalem to Caesarea', 'Under armed escort by night, Paul waits two years in Herod’s palace.'),
    'viaje-a-roma': ('The voyage to Rome', 'Caesarea to Sidon, past Cyprus to Myra, wrecked on Malta — Paul reaches Rome at last.'),
    'ultimos-anos-de-pablo': ('Between the Roman imprisonments', 'Released, Paul revisits the Aegean churches — Crete, Ephesus, Macedonia, Nicopolis.'),
    'epafras-a-roma': ('Epaphras brings news to Rome', 'The Colossian pastor crosses the sea for Paul’s help — and Colossians goes back.'),
    'epafrodito-de-filipos-a-roma': ('Epaphroditus brings the Philippians’ gift', 'Nearly dying on the road, Philippi’s messenger reaches Paul — and Philippians rides home.'),
    'tiquico-lleva-las-cartas-a-asia': ('Tychicus carries the letters to Asia', 'Ephesians and Colossians travel east with Tychicus — and Onesimus goes home.'),
    'huida-de-onesimo': ('Onesimus flees to Rome', 'A runaway slave reaches Rome — and returns to Colossae as a brother.'),
}

# Spanish book abbreviation -> (English display, our OSIS book token)
BOOK = {
    'Gé': ('Gen.', 'Gen'), 'Éx': ('Ex.', 'Exod'), 'Lv': ('Lev.', 'Lev'), 'Nú': ('Num.', 'Num'),
    'Dt': ('Deut.', 'Deut'), 'Jos': ('Josh.', 'Josh'), 'Jue': ('Judg.', 'Judg'), 'Rut': ('Ruth', 'Ruth'),
    '1S': ('1 Sam.', '1Sam'), '2S': ('2 Sam.', '2Sam'), '1Sa': ('1 Sam.', '1Sam'), '2Sa': ('2 Sam.', '2Sam'), '1R': ('1 Ki.', '1Kgs'), '2R': ('2 Ki.', '2Kgs'), '1Re': ('1 Ki.', '1Kgs'), '2Re': ('2 Ki.', '2Kgs'),
    '1Cr': ('1 Chr.', '1Chr'), '2Cr': ('2 Chr.', '2Chr'), 'Esd': ('Ezra', 'Ezra'), 'Neh': ('Neh.', 'Neh'), 'Ne': ('Neh.', 'Neh'),
    'Est': ('Esth.', 'Esth'), 'Job': ('Job', 'Job'), 'Sl': ('Ps.', 'Ps'), 'Pr': ('Prov.', 'Prov'),
    'Ec': ('Eccl.', 'Eccl'), 'Ca': ('Song', 'Song'), 'Is': ('Isa.', 'Isa'), 'Jer': ('Jer.', 'Jer'),
    'La': ('Lam.', 'Lam'), 'Ez': ('Ezek.', 'Ezek'), 'Da': ('Dan.', 'Dan'), 'Os': ('Hos.', 'Hos'),
    'Jl': ('Joel', 'Joel'), 'Am': ('Amos', 'Amos'), 'Abd': ('Obad.', 'Obad'), 'Jon': ('Jonah', 'Jonah'),
    'Mi': ('Mic.', 'Mic'), 'Nah': ('Nah.', 'Nah'), 'Hab': ('Hab.', 'Hab'), 'Sof': ('Zeph.', 'Zeph'),
    'Ag': ('Hag.', 'Hag'), 'Zac': ('Zech.', 'Zech'), 'Mal': ('Mal.', 'Mal'),
    'Mt': ('Matt.', 'Matt'), 'Mr': ('Mark', 'Mark'), 'Lc': ('Luke', 'Luke'), 'Lu': ('Luke', 'Luke'), 'Jn': ('John', 'John'),
    'Hch': ('Acts', 'Acts'), 'Ro': ('Rom.', 'Rom'), '1Co': ('1 Cor.', '1Cor'), '2Co': ('2 Cor.', '2Cor'),
    'Gál': ('Gal.', 'Gal'), 'Ef': ('Eph.', 'Eph'), 'Flp': ('Phil.', 'Phil'), 'Col': ('Col.', 'Col'),
    '1Te': ('1 Thess.', '1Thess'), '2Te': ('2 Thess.', '2Thess'), '1Ti': ('1 Tim.', '1Tim'),
    '2Ti': ('2 Tim.', '2Tim'), 'Tit': ('Titus', 'Titus'), 'Flm': ('Phlm.', 'Phlm'), 'Heb': ('Heb.', 'Heb'),
    'Stg': ('Jas.', 'Jas'), '1Pe': ('1 Pet.', '1Pet'), '2Pe': ('2 Pet.', '2Pet'), '1Jn': ('1 John', '1John'),
    '2Jn': ('2 John', '2John'), '3Jn': ('3 John', '3John'), 'Jud': ('Jude', 'Jude'), 'Ap': ('Rev.', 'Rev'),
}
BOOK_RE = re.compile(
    r'(Gé|Éx|Lv|Nú|Dt|Jos|Jue|Rut|1Sa|2Sa|1S|2S|1Re|2Re|1R|2R|1Cr|2Cr|Esd|Neh|Ne|Est|Job|Sl|Pr|Ec|Ca|Is|Jer|La|Ez|Da|Os|Jl|Am|Abd|Jon|Mi|Nah|Hab|Sof|Ag|Zac|Mal|'
    r'Mt|Mr|Lc|Jn|Hch|Ro|1Co|2Co|Gál|Ef|Flp|Col|1Te|2Te|1Ti|2Ti|Tit|Flm|Heb|Stg|1Pe|2Pe|1Jn|2Jn|3Jn|Jud|Ap|Lu|Ne)\s+')

def ref_display(ref):
    if not ref:
        return ''
    def rep(m):
        return BOOK[m.group(1)][0] + ' '
    return BOOK_RE.sub(rep, ref).strip()

def ref_osis(ref):
    """First parseable 'Book ch:v[-ch:v|v]' -> 'Book.ch.v[-ch.v|v]'."""
    if not ref:
        return ''
    m = re.match(r'^((?:\d?\w+|\w+á\w+|\w+))\s+(\d+)\s*:\s*([\d,\u2013\-; ].*)', ref.strip())
    if not m or m.group(1) not in BOOK:
        return ''
    book, ch, rest = BOOK[m.group(1)][1], m.group(2), m.group(3)
    r = re.match(r'^(\d+)(?:\s*[\u2013\-]\s*(?:(\d+)\s*:\s*)?(\d+))?', rest)
    if not r:
        return ''
    v1 = r.group(1)
    if r.group(2):  # cross-chapter
        return f'{book}.{ch}.{v1}-{r.group(2)}.{r.group(3)}'
    if r.group(3):
        return f'{book}.{ch}.{v1}-{r.group(3)}'
    return f'{book}.{ch}.{v1}'

# Spanish lugar slug -> English name, for places whose point comes from a
# candidate geometry (uncertain sites keep the place's own name, not the
# candidate's e.g. rameses -> "Rameses" not "Memphis")
NAME_ES = {
    'abel-mehola': 'Abel-meholah', 'aguas-de-merom': 'Waters of Merom', 'alus': 'Alush',
    'arbol-grande-de-tabor': 'the Great Tree of Tabor', 'aroer-de-gad': 'Aroer',
    'beer-lahai-roi': 'Beer-lahai-roi', 'benjamin': 'Benjamin',
    'betania-del-otro-lado-del-jordan': 'Bethany beyond the Jordan', 'betfague': 'Bethphage',
    'betsaida': 'Bethsaida', 'bosque-de-efrain': 'Forest of Ephraim', 'bosque-de-heret': 'Forest of Hereth',
    'cades': 'Kadesh', 'camino-de-jerusalen-a-gaza': 'the Jerusalem–Gaza road', 'carcor': 'Karkor',
    'ciudad-de-nacor': 'the city of Nahor', 'cruce-del-mar-rojo': 'Red Sea crossing', 'dan-jaan': 'Dan-jaan',
    'desierto-de-juda': 'Desert of Judah', 'efrain': 'Ephraim', 'emaus': 'Emmaus', 'enon': 'Aenon',
    'ezam': 'Etham', 'gad': 'Gad', 'gat': 'Gath', 'getsemani': 'Gethsemane', 'golgota': 'Golgotha',
    'gosen': 'Goshen', 'guedor-de-simeon': 'Gedor', 'habor': 'Habor', 'hai': 'Ai', 'hakila': 'Hachilah',
    'hala': 'Halah', 'harada': 'Haradah', 'haroset': 'Harosheth', 'hasmona': 'Hashmonah', 'hoba': 'Hobah',
    'horma': 'Hormah', 'israel': 'Israel', 'jabes-galaad': 'Jabesh-gilead', 'jahaz': 'Jahaz',
    'jazer': 'Jazer', 'juda': 'Judea', 'libna-del-desierto': 'desert Libnah',
    'lugar-de-hospedaje-de-kimham': 'Kimham’s lodging', 'magadan': 'Magadan', 'mahanaim': 'Mahanaim',
    'manases': 'Manasseh', 'maquelot': 'Makheloth', 'mitca': 'Mithkah', 'monte-sinai': 'Mount Sinai',
    'monte-sefer': 'Mount Sepher', 'moserot': 'Moseroth', 'nahaliel': 'Nahaliel', 'obot': 'Oboth',
    'paso-de-heres': 'Pass of Heres', 'penasco-de-las-divisiones': 'Rock of the Divisions', 'perea': 'Perea',
    'perez-uza': 'Perez-uzzah', 'pihahirot': 'Pi-hahiroth', 'quehelata': 'Kehelathah',
    'quiryat-huzot': 'Kiriath-huzoth', 'rameses': 'Rameses', 'rehob': 'Rehob', 'reino-de-saba': 'Sheba',
    'rio-ahava': 'Ahava Canal', 'ritma': 'Rithmah', 'saalim': 'Shaalim', 'simeon': 'Simeon',
    'sodoma': 'Sodom', 'sucot-de-egipto': 'Succoth', 'tabera': 'Taberah', 'tahat': 'Tahath',
    'tahpanhes': 'Tahpanhes', 'tahtim-hodsi': 'Tahtim-hodshi', 'tare': 'Terah',
    'tierra-de-mizpa': 'land of Mizpah', 'valle-de-kerit': 'Cherith Ravine', 'valle-de-save': 'Valley of Shaveh',
    'zaananim': 'Zaanannim', 'zelza': 'Zelzah', 'zoar': 'Zoar', 'zuf': 'Zuph',
}
# unknown_area words -> English
UA_NAME = {
    'Oriente': 'the East', 'su país': 'the east (homeward)', 'la región montañosa': 'the hill country',
    'el campamento': 'the camp', 'su lugar': 'the Midianites by Moab',
}

# atlas persona id -> our person slug prefix (or exact slug)
PERSONA = {
    'abrahan': 'abraham', 'kedorlaomer': 'chedorlaomer', 'lot': 'lot', 'agar': 'hagar',
    'rebeca': 'rebekah', 'isaac': 'isaac', 'jacob': 'jacob', 'laban': 'laban', 'esau': 'esau',
    'jose-hijo-de-jacob': 'joseph', 'juda-hijo-de-jacob': 'judah', 'ruben-hijo-de-jacob': 'reuben',
    'simeon-hijo-de-jacob': 'simeon', 'moises': 'moses', 'aaron': 'aaron', 'jetro': 'jethro',
    'josue-hijo-de-nun': 'joshua', 'balaam': 'balaam', 'caleb-hijo-de-jefune': 'caleb',
    'finehas-hijo-de-eleazar': 'phinehas', 'noemi': 'naomi', 'elimelec': 'elimelech',
    'barac': 'barak', 'sisara-de-haroset': 'sisera', 'gedeon': 'gideon',
    'abimelec-hijo-de-gedeon': 'abimelech', 'jotan-hijo-de-gedeon': 'jotham',
    'ehud-hijo-de-guera': 'ehud', 'elcana-hijo-de-jeroham': 'elkanah', 'ana-madre-de-samuel': 'hannah',
    'jefte': 'jephthah', 'jonatan-levita': 'jonathan', 'samuel': 'samuel', 'sanson': 'samson',
    'saul': 'saul', 'abiatar': 'abiathar', 'david': 'david', 'abner': 'abner',
    'joab-hijo-de-zeruya': 'joab', 'recab-hijo-de-rimon': 'rechab', 'ahimaaz-hijo-de-sadoc': 'ahimaaz',
    'ahitofel': 'ahithophel', 'urias-el-hitita': 'uriah', 'absalon': 'absalom', 'rezon': 'rezon',
    'hadad-el-edomita': 'hadad', 'jonatan-hijo-de-abiatar': 'jonathan', 'simei-hijo-de-guera': 'shimei',
    'salomon': 'solomon', 'hiram-rey-de-tiro': 'hiram', 'hiram-artesano': 'hiram',
    'jeroboan-i': 'jeroboam', 'rehoboam': 'rehoboam', 'sisaq': 'shishak', 'abias-de-juda': 'abijah',
    'asa': 'asa', 'acab': 'ahab', 'jehosafat': 'jehoshaphat', 'elias-profeta': 'elijah',
    'eliseo': 'elisha', 'naaman-el-sirio': 'naaman', 'jehoram-de-israel': 'jehoram',
    'ocozias-de-juda': 'ahaziah', 'jehu-de-israel': 'jehu', 'hazael': 'hazael',
    'jehoas-de-israel': 'jehoash', 'amasias': 'amaziah', 'uzias': 'uzziah',
    'tiglat-pileser-iii': 'tilgath-pilneser', 'acaz': 'ahaz', 'jonas-profeta': 'jonah',
    'amos-profeta': 'amos', 'mesobab': None, 'abimelec-de-tiempos-de-isaac': 'abimelech', 'pelatias-hijo-de-isi': 'palatiah',
    'azarias-hijo-de-jehohanan': 'azariah', 'senaquerib': 'sennacherib',
    'adramelec-hijo-de-senaquerib': 'adrammelech', 'manases-de-juda': 'manasseh',
    'josias': 'josiah', 'neko': 'pharaoh-nechoh', 'uriya-hijo-de-semaya': 'urijah',
    'jehoacaz-de-juda': 'jehoahaz', 'jeremias-profeta': 'jeremiah', 'daniel': 'daniel',
    'joaquin': 'jehoiachin', 'nabucodonosor-ii': 'nebuchadnezzar', 'sedequias': 'zedekiah',
    'nebuzaradan': 'nebuzar-adan', 'elasa': 'elasah', 'seraya-hijo-de-nerias': 'seraiah',
    'johanan-hijo-de-carea': 'johanan', 'ismael-hijo-de-netanias': 'ishmael',
    'zorobabel': 'zerubbabel', 'esdras': 'ezra', 'nehemias': 'nehemiah',
    'heldai-de-la-corona': 'heldai', 'sarezer-de-betel': 'sharezer', 'rehum-funcionario-persa': 'rehum',
    'maria-madre-de-jesus': 'mary', 'jose-esposo-de-maria': 'joseph', 'juan-el-bautista': 'john',
    'jesus': 'jesus_905', 'cleopas': 'cleophas', 'eunuco-etiope': None,
    'felipe-evangelizador': 'philip', 'pablo': 'paul_2479', 'bernabe': 'barnabas', 'pedro': 'peter',
    'herodes-agripa-i': 'herod', 'agabo': 'agabus', 'juan-marcos': 'mark', 'judas-barsabas': 'judas',
    'aquila': 'aquila', 'timoteo': 'timotheus', 'apolos': 'apollos', 'tito': 'titus',
    'estefanas': 'stephanas', 'febe': 'phebe', 'festo': 'festus', 'epafras': 'epaphras',
    'epafrodito': 'epaphroditus', 'onesimo': 'onesimus', 'tiquico': 'tychicus',
    'crescente': 'crescens', 'demas': 'demas', 'onesiforo': 'onesiphorus',
    'herodes-el-grande': 'herod',
}
# disambiguation by display-name fragment
PERSONA_NAME = {
    'juan-el-bautista': 'baptist', 'felipe-evangelizador': 'evangelist',
    'juan-marcos': 'mark', 'herodes-agripa-i': 'agrippa', 'herodes-el-grande': 'herod the great',
    'josue-hijo-de-nun': 'nun', 'caleb-hijo-de-jefune': 'nun',  # caleb son of jephunneh
    'finehas-hijo-de-eleazar': 'eleazar', 'pedro': 'peter', 'jesus': 'jesus',
}
# a couple of atlas ids -> display-name substring to prefer
PERSONA_DISAMBIG = {
    'caleb-hijo-de-jefune': 'jephunneh', 'josue-hijo-de-nun': 'nun',
    'finehas-hijo-de-eleazar': 'eleazar',
}

def slugify(s):
    s = unicodedata.normalize('NFKD', s).encode('ascii', 'ignore').decode()
    s = re.sub(r'[^a-z0-9]+', '-', s.lower()).strip('-')
    return s

def title_en(s):
    s = s.replace('-', ' ')
    w = s.title().split(' ')
    for i in range(1, len(w)):
        if w[i].lower() in ('of', 'the', 'de', 'in'):
            w[i] = w[i].lower()
    return ' '.join(w)

def load_atlas():
    os.makedirs(os.path.dirname(CACHE), exist_ok=True)
    if not os.path.exists(CACHE):
        print('fetching atlas data ...')
        with urllib.request.urlopen(ATLAS_URL, timeout=120) as r:
            data = r.read()
        with open(CACHE, 'wb') as f:
            f.write(data)
    return json.load(open(CACHE, encoding='utf-8'))

def main():
    atlas = load_atlas()
    lugares = atlas['lugares']
    viajes = {v['id']: v for v in atlas['viajes']}

    idx = json.load(open(os.path.join(ROOT, 'public/data/index.json')))
    people = idx['p']  # [slug,name,role,year,eraE,gender,tribe,mentions,...]
    places_data = json.load(open(os.path.join(ROOT, 'public/data/places.json')))
    # places.json rows: [slug, name, kind, vc, eraE, x, y, born, died, firstRef, eras]
    pxy = [(p[5], p[6]) for p in places_data['p']]
    pnames = [p[1] for p in places_data['p']]

    def nearest_place(x, y):
        best, bi = 1e9, -1
        for i, (px, py) in enumerate(pxy):
            d = (px - x) ** 2 + (py - y) ** 2
            if d < best:
                best, bi = d, i
        return bi, math.sqrt(best)

    def person_idx(persona, ymid):
        pref = PERSONA.get(persona or '')
        if not pref:
            return -1
        cand = [i for i, p in enumerate(people) if p[0] == pref or p[0].rsplit('_', 1)[0] == pref]
        if not cand:
            return -1
        hint = PERSONA_DISAMBIG.get(persona or '')
        if hint:
            cand2 = [i for i in cand if hint in people[i][1].lower()]
            if cand2:
                cand = cand2
        cand.sort(key=lambda i: (abs((people[i][4] or 0) - ymid), -len(people[i][2] or '')))  # year closeness
        return cand[0]

    missing, out, aliases, seen_ids = [], [], {}, set()
    for jid, (title, lede) in JOURNEYS.items():
        v = viajes.get(jid)
        if not v:
            missing.append(jid)
            continue
        stops = []
        for p in sorted(v.get('paradas', []), key=lambda q: q['orden']):
            lugar = p.get('lugar')
            ua = p.get('unknown_area') or {}
            name = None
            x = y = None
            if lugar and lugar in lugares and lugares[lugar].get('lat') is not None:
                l = lugares[lugar]
                x, y = project(l['lat'], l['lon'])
                url = (l.get('coord_url') or '').rstrip('/')
                if url:
                    nm = url.split('/')[-1]
                    nm = re.sub(r'-\d+$', '', nm)
                    name = title_en(nm)
                if not name:
                    name = title_en(lugar)
            elif lugar and lugar in lugares and (lugares[lugar].get('candidatos') or []):
                # uncertain site: first favoured candidate's geometry gives the point
                l = lugares[lugar]
                cands = [c for c in l['candidatos'] if 'favorecido' in (c.get('estado') or '')] or l['candidatos']
                cand = cands[0]; g = cand.get('geometria') or {}
                if g.get('lat') is not None:
                    x, y = project(g['lat'], g['lon'])
                name = NAME_ES.get(lugar)
                if not name:
                    url = (cand.get('coord_url') or '').rstrip('/')
                    name = title_en(re.sub(r'-\d+$', '', url.split('/')[-1])) if url else title_en(lugar)
            else:
                guesses = ua.get('guesses') or []
                if guesses:
                    c = guesses[0].get('center')
                    if c:
                        x, y = project(c['lat'], c['lon'])
                    name = UA_NAME.get(ua.get('words')) or title_en(slugify(ua.get('words') or 'unknown'))
                else:
                    name = title_en(ua.get('words') or 'the region')
            if x is None:
                continue
            # snap to our place if very close -> gives english name + link
            bi, dist = nearest_place(x, y)
            pidx = -1
            if dist < 10 and name and pnames[bi].lower().split(' ')[0][:4] == name.lower().split(' ')[0][:4]:
                pidx = bi
                name = pnames[bi]
            f = p.get('fecha') or {}
            ya = int(f.get('desde')) if f.get('desde') is not None else None
            yb = int(f.get('hasta')) if f.get('hasta') is not None else ya
            ref = ref_display(p.get('referencia') or '')
            osis = ref_osis(p.get('referencia') or '')
            pb = 1 if p.get('pass_by') else 0
            stops.append([x, y, pidx, name, ya, yb, ref, osis, pb])
        if len(stops) < 2:
            continue
        fa = v.get('fecha') or {}
        ya = int(fa.get('desde')) if fa.get('desde') is not None else stops[0][4] or 0
        yb = int(fa.get('hasta')) if fa.get('hasta') is not None else ya
        pi = person_idx(v.get('persona'), (ya + yb) / 2)
        ref = ref_display(v.get('referencia') or '')
        base = slugify(title)
        if base.startswith('the-'): base = base[4:]
        nid, n = base, 2
        while nid in seen_ids:
            nid = f'{base}-{n}'; n += 1
        seen_ids.add(nid)
        aliases[jid] = nid
        out.append([nid, title, lede or '', pi, ya, yb, ref, stops])

    out.sort(key=lambda j: (j[4], j[0]))
    if missing:
        print('MISSING journey ids:', missing)
    with open(os.path.join(ROOT, 'public/data/journeys.json'), 'w') as f:
        json.dump({'w': MAP_W, 'h': MAP_H, 'j': out, 'a': aliases}, f, separators=(',', ':'))
    print(f'wrote journeys.json: {len(out)} journeys, {sum(len(j[7]) for j in out)} stops')
    unm = [j[0] for j in out if j[3] < 0]
    print('no person match:', len(unm), unm[:10])

if __name__ == '__main__':
    main()
