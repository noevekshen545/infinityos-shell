"""Offline OCR translator for InfinityOS.

Tesseract reads the image, a small template phrasebook translates common UI
text, and Pillow can paint the translation over the original text boxes.
Nothing here sends data anywhere unless the caller explicitly enables the
optional online mode.
"""
from __future__ import annotations

import base64
import io
import json
import os
import re
import shutil
import subprocess
import time
import urllib.parse
import urllib.request
from pathlib import Path

HOME = Path.home()
OUTPUT_DIR = HOME / "Pictures" / "Translator"
FONT_CANDIDATES = (
    "/usr/share/fonts/noto/NotoSans-Regular.ttf",
    "/usr/share/fonts/TTF/DejaVuSans.ttf",
    "/usr/share/fonts/dejavu/DejaVuSans.ttf",
)

LANGUAGES = [
    ("en", "English"),
    ("ru", "Русский"),
    ("de", "Deutsch"),
    ("fr", "Français"),
    ("es", "Español"),
    ("it", "Italiano"),
    ("pt", "Português"),
    ("pl", "Polski"),
    ("uk", "Українська"),
    ("tr", "Türkçe"),
]
_LANG_INDEX = {code: index + 1 for index, (code, _name) in enumerate(LANGUAGES)}
_OCR_TO_LANG = {
    "eng": "en", "rus": "ru", "deu": "de", "fra": "fr", "spa": "es",
    "ita": "it", "por": "pt", "pol": "pl", "ukr": "uk", "tur": "tr",
}

# en, ru, de, fr, es, it, pt, pl, uk, tr
_TABLE = [
    ("hello", "hello", "привет", "hallo", "bonjour", "hola", "ciao", "olá", "cześć", "привіт", "merhaba"),
    ("goodbye", "goodbye", "пока", "auf wiedersehen", "au revoir", "adiós", "arrivederci", "tchau", "do widzenia", "до побачення", "hoşça kal"),
    ("please", "please", "пожалуйста", "bitte", "s'il vous plaît", "por favor", "per favore", "por favor", "proszę", "будь ласка", "lütfen"),
    ("thank you", "thank you", "спасибо", "danke", "merci", "gracias", "grazie", "obrigado", "dziękuję", "дякую", "teşekkürler"),
    ("yes", "yes", "да", "ja", "oui", "sí", "sì", "sim", "tak", "так", "evet"),
    ("no", "no", "нет", "nein", "non", "no", "no", "não", "nie", "ні", "hayır"),
    ("ok", "ok", "хорошо", "ok", "d'accord", "vale", "va bene", "ok", "dobrze", "гаразд", "tamam"),
    ("cancel", "cancel", "отмена", "abbrechen", "annuler", "cancelar", "annulla", "cancelar", "anuluj", "скасувати", "iptal"),
    ("save", "save", "сохранить", "speichern", "enregistrer", "guardar", "salva", "salvar", "zapisz", "зберегти", "kaydet"),
    ("open", "open", "открыть", "öffnen", "ouvrir", "abrir", "apri", "abrir", "otwórz", "відкрити", "aç"),
    ("open settings", "open settings", "открыть настройки", "einstellungen öffnen", "ouvrir les paramètres", "abrir ajustes", "apri impostazioni", "abrir configurações", "otwórz ustawienia", "відкрити налаштування", "ayarları aç"),
    ("save changes", "save changes", "сохранить изменения", "änderungen speichern", "enregistrer les modifications", "guardar cambios", "salva modifiche", "salvar alterações", "zapisz zmiany", "зберегти зміни", "değişiklikleri kaydet"),
    ("connection error", "connection error", "ошибка подключения", "verbindungsfehler", "erreur de connexion", "error de conexión", "errore di connessione", "erro de conexão", "błąd połączenia", "помилка підключення", "bağlantı hatası"),
    ("close", "close", "закрыть", "schließen", "fermer", "cerrar", "chiudi", "fechar", "zamknij", "закрити", "kapat"),
    ("file", "file", "файл", "datei", "fichier", "archivo", "file", "arquivo", "plik", "файл", "dosya"),
    ("edit", "edit", "изменить", "bearbeiten", "modifier", "editar", "modifica", "editar", "edytuj", "редагувати", "düzenle"),
    ("view", "view", "вид", "ansicht", "affichage", "ver", "visualizza", "exibir", "widok", "вигляд", "görünüm"),
    ("help", "help", "помощь", "hilfe", "aide", "ayuda", "aiuto", "ajuda", "pomoc", "допомога", "yardım"),
    ("settings", "settings", "настройки", "einstellungen", "paramètres", "ajustes", "impostazioni", "configurações", "ustawienia", "налаштування", "ayarlar"),
    ("search", "search", "поиск", "suchen", "rechercher", "buscar", "cerca", "pesquisar", "szukaj", "пошук", "ara"),
    ("copy", "copy", "копировать", "kopieren", "copier", "copiar", "copia", "copiar", "kopiuj", "копіювати", "kopyala"),
    ("paste", "paste", "вставить", "einfügen", "coller", "pegar", "incolla", "colar", "wklej", "вставити", "yapıştır"),
    ("delete", "delete", "удалить", "löschen", "supprimer", "eliminar", "elimina", "excluir", "usuń", "видалити", "sil"),
    ("download", "download", "скачать", "herunterladen", "télécharger", "descargar", "scarica", "baixar", "pobierz", "завантажити", "indir"),
    ("install", "install", "установить", "installieren", "installer", "instalar", "installa", "instalar", "zainstaluj", "встановити", "yükle"),
    ("update", "update", "обновить", "aktualisieren", "mettre à jour", "actualizar", "aggiorna", "atualizar", "aktualizuj", "оновити", "güncelle"),
    ("remove", "remove", "удалить", "entfernen", "retirer", "quitar", "rimuovi", "remover", "usuń", "видалити", "kaldır"),
    ("add", "add", "добавить", "hinzufügen", "ajouter", "añadir", "aggiungi", "adicionar", "dodaj", "додати", "ekle"),
    ("new", "new", "новый", "neu", "nouveau", "nuevo", "nuovo", "novo", "nowy", "новий", "yeni"),
    ("name", "name", "имя", "name", "nom", "nombre", "nome", "nome", "nazwa", "ім'я", "ad"),
    ("password", "password", "пароль", "passwort", "mot de passe", "contraseña", "password", "senha", "hasło", "пароль", "şifre"),
    ("username", "username", "имя пользователя", "benutzername", "nom d'utilisateur", "usuario", "nome utente", "usuário", "nazwa użytkownika", "ім'я користувача", "kullanıcı adı"),
    ("email", "email", "эл. почта", "e-mail", "e-mail", "correo", "email", "e-mail", "e-mail", "ел. пошта", "e-posta"),
    ("network", "network", "сеть", "netzwerk", "réseau", "red", "rete", "rede", "sieć", "мережа", "ağ"),
    ("internet", "internet", "интернет", "internet", "internet", "internet", "internet", "internet", "internet", "інтернет", "internet"),
    ("connected", "connected", "подключено", "verbunden", "connecté", "conectado", "connesso", "conectado", "połączono", "підключено", "bağlı"),
    ("disconnected", "disconnected", "отключено", "getrennt", "déconnecté", "desconectado", "disconnesso", "desconectado", "rozłączono", "відключено", "bağlantı kesildi"),
    ("wi-fi", "wi-fi", "wi-fi", "wlan", "wi-fi", "wifi", "wi-fi", "wi-fi", "wi-fi", "wi-fi", "wi-fi"),
    ("bluetooth", "bluetooth", "bluetooth", "bluetooth", "bluetooth", "bluetooth", "bluetooth", "bluetooth", "bluetooth", "bluetooth", "bluetooth"),
    ("display", "display", "дисплей", "anzeige", "écran", "pantalla", "schermo", "tela", "ekran", "дисплей", "ekran"),
    ("sound", "sound", "звук", "ton", "son", "sonido", "audio", "som", "dźwięk", "звук", "ses"),
    ("power", "power", "питание", "strom", "alimentation", "energía", "alimentazione", "energia", "zasilanie", "живлення", "güç"),
    ("battery", "battery", "батарея", "akku", "batterie", "batería", "batteria", "bateria", "bateria", "батарея", "pil"),
    ("charging", "charging", "зарядка", "wird geladen", "en charge", "cargando", "in carica", "carregando", "ładowanie", "заряджання", "şarj oluyor"),
    ("language", "language", "язык", "sprache", "langue", "idioma", "lingua", "idioma", "język", "мова", "dil"),
    ("keyboard", "keyboard", "клавиатура", "tastatur", "clavier", "teclado", "tastiera", "teclado", "klawiatura", "клавіатура", "klavye"),
    ("mouse", "mouse", "мышь", "maus", "souris", "ratón", "mouse", "mouse", "mysz", "миша", "fare"),
    ("printer", "printer", "принтер", "drucker", "imprimante", "impresora", "stampante", "impressora", "drukarka", "принтер", "yazıcı"),
    ("camera", "camera", "камера", "kamera", "caméra", "cámara", "fotocamera", "câmera", "kamera", "камера", "kamera"),
    ("microphone", "microphone", "микрофон", "mikrofon", "microphone", "micrófono", "microfono", "microfone", "mikrofon", "мікрофон", "mikrofon"),
    ("volume", "volume", "громкость", "lautstärke", "volume", "volumen", "volume", "volume", "głośność", "гучність", "ses"),
    ("brightness", "brightness", "яркость", "helligkeit", "luminosité", "brillo", "luminosità", "brilho", "jasność", "яскравість", "parlaklık"),
    ("workspace", "workspace", "рабочее пространство", "arbeitsbereich", "espace de travail", "espacio de trabajo", "area di lavoro", "área de trabalho", "obszar roboczy", "робочий простір", "çalışma alanı"),
    ("window", "window", "окно", "fenster", "fenêtre", "ventana", "finestra", "janela", "okno", "вікно", "pencere"),
    ("desktop", "desktop", "рабочий стол", "schreibtisch", "bureau", "escritorio", "scrivania", "área de trabalho", "pulpit", "робочий стіл", "masaüstü"),
    ("folder", "folder", "папка", "ordner", "dossier", "carpeta", "cartella", "pasta", "folder", "папка", "klasör"),
    ("document", "document", "документ", "dokument", "document", "documento", "documento", "documento", "dokument", "документ", "belge"),
    ("image", "image", "изображение", "bild", "image", "imagen", "immagine", "imagem", "obraz", "зображення", "resim"),
    ("video", "video", "видео", "video", "vidéo", "vídeo", "video", "vídeo", "wideo", "відео", "video"),
    ("music", "music", "музыка", "musik", "musique", "música", "musica", "música", "muzyka", "музика", "müzik"),
    ("archive", "archive", "архив", "archiv", "archive", "archivo", "archivio", "arquivo", "archiwum", "архів", "arşiv"),
    ("computer", "computer", "компьютер", "computer", "ordinateur", "ordenador", "computer", "computador", "komputer", "комп'ютер", "bilgisayar"),
    ("system", "system", "система", "system", "système", "sistema", "sistema", "sistema", "system", "система", "sistem"),
    ("security", "security", "безопасность", "sicherheit", "sécurité", "seguridad", "sicurezza", "segurança", "bezpieczeństwo", "безпека", "güvenlik"),
    ("privacy", "privacy", "приватность", "datenschutz", "confidentialité", "privacidad", "privacy", "privacidade", "prywatność", "приватність", "gizlilik"),
    ("version", "version", "версия", "version", "version", "versión", "versione", "versão", "wersja", "версія", "sürüm"),
    ("license", "license", "лицензия", "lizenz", "licence", "licencia", "licenza", "licença", "licencja", "ліцензія", "lisans"),
    ("about", "about", "о программе", "über", "à propos", "acerca de", "informazioni", "sobre", "o programie", "про програму", "hakkında"),
    ("back", "back", "назад", "zurück", "retour", "atrás", "indietro", "voltar", "wstecz", "назад", "geri"),
    ("next", "next", "далее", "weiter", "suivant", "siguiente", "avanti", "próximo", "dalej", "далі", "ileri"),
    ("finish", "finish", "готово", "fertig", "terminer", "finalizar", "fine", "concluir", "zakończ", "готово", "bitir"),
    ("continue", "continue", "продолжить", "weiter", "continuer", "continuar", "continua", "continuar", "kontynuuj", "продовжити", "devam"),
    ("retry", "retry", "повторить", "wiederholen", "réessayer", "reintentar", "riprova", "tentar novamente", "ponów", "повторити", "tekrar dene"),
    ("error", "error", "ошибка", "fehler", "erreur", "error", "errore", "erro", "błąd", "помилка", "hata"),
    ("warning", "warning", "предупреждение", "warnung", "avertissement", "advertencia", "avviso", "aviso", "ostrzeżenie", "попередження", "uyarı"),
    ("success", "success", "успешно", "erfolg", "succès", "éxito", "successo", "sucesso", "sukces", "успіх", "başarılı"),
    ("failed", "failed", "не удалось", "fehlgeschlagen", "échec", "falló", "non riuscito", "falhou", "nie udało się", "не вдалося", "başarısız"),
    ("loading", "loading", "загрузка", "wird geladen", "chargement", "cargando", "caricamento", "carregando", "ładowanie", "завантаження", "yükleniyor"),
    ("file not found", "file not found", "файл не найден", "datei nicht gefunden", "fichier introuvable", "archivo no encontrado", "file non trovato", "arquivo não encontrado", "nie znaleziono pliku", "файл не знайдено", "dosya bulunamadı"),
    ("access denied", "access denied", "доступ запрещён", "zugriff verweigert", "accès refusé", "acceso denegado", "accesso negato", "acesso negado", "odmowa dostępu", "доступ заборонено", "erişim reddedildi"),
    ("connection failed", "connection failed", "не удалось подключиться", "verbindung fehlgeschlagen", "connexion échouée", "conexión fallida", "connessione non riuscita", "falha na conexão", "połączenie nie powiodło się", "не вдалося підключитися", "bağlantı başarısız"),
    ("are you sure", "are you sure", "вы уверены", "sind sie sicher", "êtes-vous sûr", "¿estás seguro", "sei sicuro", "tem certeza", "czy na pewno", "ви впевнені", "emin misiniz"),
    ("try again", "try again", "попробуйте снова", "versuchen sie es erneut", "réessayez", "inténtalo de nuevo", "riprova", "tente novamente", "spróbuj ponownie", "спробуйте ще раз", "tekrar deneyin"),
    ("good morning", "good morning", "доброе утро", "guten morgen", "bonjour", "buenos días", "buongiorno", "bom dia", "dzień dobry", "доброго ранку", "günaydın"),
    ("good evening", "good evening", "добрый вечер", "guten abend", "bonsoir", "buenas tardes", "buonasera", "boa noite", "dobry wieczór", "добрий вечір", "iyi akşamlar"),
    ("good night", "good night", "доброй ночи", "gute nacht", "bonne nuit", "buenas noches", "buonanotte", "boa noite", "dobranoc", "на добраніч", "iyi geceler"),
    ("how are you", "how are you", "как дела", "wie geht es dir", "comment ça va", "cómo estás", "come stai", "como vai", "jak się masz", "як справи", "nasılsın"),
    ("what is your name", "what is your name", "как вас зовут", "wie heißen sie", "comment vous appelez-vous", "cómo te llamas", "come ti chiami", "qual é o seu nome", "jak się nazywasz", "як вас звати", "adınız ne"),
    ("my name is", "my name is", "меня зовут", "ich heiße", "je m'appelle", "me llamo", "mi chiamo", "meu nome é", "nazywam się", "мене звати", "benim adım"),
    ("where is", "where is", "где находится", "wo ist", "où est", "dónde está", "dov'è", "onde fica", "gdzie jest", "де знаходиться", "nerede"),
    ("how much", "how much", "сколько стоит", "wie viel", "combien", "cuánto", "quanto", "quanto", "ile", "скільки", "ne kadar"),
    ("i don't understand", "i don't understand", "я не понимаю", "ich verstehe nicht", "je ne comprends pas", "no entiendo", "non capisco", "eu não entendo", "nie rozumiem", "я не розумію", "anlamıyorum"),
    ("do you speak english", "do you speak english", "вы говорите по-английски", "sprechen sie englisch", "parlez-vous anglais", "hablas inglés", "parli inglese", "você fala inglês", "czy mówisz po angielsku", "ви розмовляєте англійською", "ingilizce konuşuyor musunuz"),
    ("help me", "help me", "помогите", "helfen sie mir", "aidez-moi", "ayúdame", "aiutami", "ajude-me", "pomóż mi", "допоможіть", "bana yardım et"),
    ("i", "i", "я", "ich", "je", "yo", "io", "eu", "ja", "я", "ben"),
    ("you", "you", "вы", "sie", "vous", "tú", "tu", "você", "ty", "ви", "sen"),
    ("he", "he", "он", "er", "il", "él", "lui", "ele", "on", "він", "o"),
    ("she", "she", "она", "sie", "elle", "ella", "lei", "ela", "ona", "вона", "o"),
    ("it", "it", "оно", "es", "il", "ello", "esso", "isso", "to", "воно", "o"),
    ("we", "we", "мы", "wir", "nous", "nosotros", "noi", "nós", "my", "ми", "biz"),
    ("they", "they", "они", "sie", "ils", "ellos", "loro", "eles", "oni", "вони", "onlar"),
    ("my", "my", "мой", "mein", "mon", "mi", "mio", "meu", "mój", "мій", "benim"),
    ("your", "your", "ваш", "ihr", "votre", "tu", "tuo", "seu", "twój", "ваш", "sizin"),
    ("this", "this", "это", "dies", "ceci", "esto", "questo", "isto", "to", "це", "bu"),
    ("that", "that", "то", "das", "cela", "eso", "quello", "isso", "tamto", "те", "şu"),
    ("what", "what", "что", "was", "quoi", "qué", "cosa", "o que", "co", "що", "ne"),
    ("where", "where", "где", "wo", "où", "dónde", "dove", "onde", "gdzie", "де", "nerede"),
    ("when", "when", "когда", "wann", "quand", "cuándo", "quando", "quando", "kiedy", "коли", "ne zaman"),
    ("why", "why", "почему", "warum", "pourquoi", "por qué", "perché", "por que", "dlaczego", "чому", "neden"),
    ("how", "how", "как", "wie", "comment", "cómo", "come", "como", "jak", "як", "nasıl"),
    ("who", "who", "кто", "wer", "qui", "quién", "chi", "quem", "kto", "хто", "kim"),
    ("all", "all", "все", "alle", "tout", "todo", "tutto", "tudo", "wszystko", "всі", "tümü"),
    ("more", "more", "больше", "mehr", "plus", "más", "più", "mais", "więcej", "більше", "daha fazla"),
    ("less", "less", "меньше", "weniger", "moins", "menos", "meno", "menos", "mniej", "менше", "daha az"),
    ("good", "good", "хороший", "gut", "bon", "bueno", "buono", "bom", "dobry", "добрий", "iyi"),
    ("bad", "bad", "плохой", "schlecht", "mauvais", "malo", "cattivo", "ruim", "zły", "поганий", "kötü"),
    ("fast", "fast", "быстрый", "schnell", "rapide", "rápido", "veloce", "rápido", "szybki", "швидкий", "hızlı"),
    ("slow", "slow", "медленный", "langsam", "lent", "lento", "lento", "lento", "wolny", "повільний", "yavaş"),
    ("on", "on", "включено", "an", "activé", "activado", "attivo", "ligado", "włączone", "увімкнено", "açık"),
    ("off", "off", "выключено", "aus", "désactivé", "desactivado", "spento", "desligado", "wyłączone", "вимкнено", "kapalı"),
    ("with", "with", "с", "mit", "avec", "con", "con", "com", "z", "з", "ile"),
    ("without", "without", "без", "ohne", "sans", "sin", "senza", "sem", "bez", "без", "olmadan"),
    ("for", "for", "для", "für", "pour", "para", "per", "para", "dla", "для", "için"),
    ("from", "from", "из", "von", "de", "de", "da", "de", "z", "з", "den"),
    ("to", "to", "в", "zu", "à", "a", "a", "para", "do", "до", "e"),
    ("and", "and", "и", "und", "et", "y", "e", "e", "i", "і", "ve"),
    ("or", "or", "или", "oder", "ou", "o", "o", "ou", "lub", "або", "veya"),
    ("but", "but", "но", "aber", "mais", "pero", "ma", "mas", "ale", "але", "ama"),
    ("not", "not", "не", "nicht", "ne", "no", "non", "não", "nie", "не", "değil"),
    ("can", "can", "может", "kann", "peut", "puede", "può", "pode", "może", "може", "olabilir"),
    ("need", "need", "нужно", "brauchen", "besoin", "necesitar", "bisogno", "precisa", "potrzebujesz", "потрібно", "gerek"),
    ("want", "want", "хочу", "wollen", "vouloir", "querer", "volere", "querer", "chcieć", "хочу", "istemek"),
    ("have", "have", "иметь", "haben", "avoir", "tener", "avere", "ter", "mieć", "мати", "sahip"),
    ("do", "do", "делать", "tun", "faire", "hacer", "fare", "fazer", "robić", "робити", "yapmak"),
    ("make", "make", "создать", "machen", "faire", "hacer", "fare", "fazer", "tworzyć", "створювати", "yapmak"),
    ("go", "go", "идти", "gehen", "aller", "ir", "andare", "ir", "iść", "йти", "gitmek"),
    ("come", "come", "приходить", "kommen", "venir", "venir", "venire", "vir", "przyjść", "приходити", "gelmek"),
    ("see", "see", "видеть", "sehen", "voir", "ver", "vedere", "ver", "widzieć", "бачити", "görmek"),
    ("know", "know", "знать", "wissen", "savoir", "saber", "sapere", "saber", "wiedzieć", "знати", "bilmek"),
    ("think", "think", "думать", "denken", "penser", "pensar", "pensare", "pensar", "myśleć", "думати", "düşünmek"),
    ("say", "say", "говорить", "sagen", "dire", "decir", "dire", "dizer", "mówić", "говорити", "söylemek"),
    ("read", "read", "читать", "lesen", "lire", "leer", "leggere", "ler", "czytać", "читати", "okumak"),
    ("write", "write", "писать", "schreiben", "écrire", "escribir", "scrivere", "escrever", "pisać", "писати", "yazmak"),
    ("work", "work", "работать", "arbeiten", "travailler", "trabajar", "lavorare", "trabalhar", "pracować", "працювати", "çalışmak"),
    ("play", "play", "играть", "spielen", "jouer", "jugar", "giocare", "jogar", "grać", "грати", "oynamak"),
    ("buy", "buy", "купить", "kaufen", "acheter", "comprar", "comprare", "comprar", "kupić", "купити", "satın almak"),
    ("pay", "pay", "платить", "bezahlen", "payer", "pagar", "pagare", "pagar", "płacić", "платити", "ödemek"),
    ("wait", "wait", "ждать", "warten", "attendre", "esperar", "aspettare", "esperar", "czekać", "чекати", "beklemek"),
    ("start", "start", "запуск", "start", "démarrer", "iniciar", "avvia", "iniciar", "start", "запуск", "başlat"),
    ("stop", "stop", "остановить", "stoppen", "arrêter", "detener", "ferma", "parar", "zatrzymaj", "зупинити", "durdur"),
]

_INDEX = {}
for _row in _TABLE:
    for _code, _value in zip([code for code, _ in LANGUAGES], _row):
        _INDEX.setdefault(_code, {})[_value.strip().lower()] = _row


def _normalise(value):
    return re.sub(r"\s+", " ", str(value or "").strip().lower())


def _target_value(row, target):
    try:
        return row[_LANG_INDEX.get(target, 1)]
    except (IndexError, KeyError):
        return row[1]


def _match_phrase(text, source):
    table = _INDEX.get(source, {})
    key = _normalise(text).strip(" .,!?:;()[]{}\"'")
    return table.get(key)


def _translate_word(word, source, target):
    if word == "":
        return word
    lower = word.lower()
    table = _INDEX.get(source, {})
    row = table.get(lower)
    if row is None:
        row = _INDEX.get("en", {}).get(lower)
    if row is None:
        return word
    value = _target_value(row, target)
    if word.isupper() and len(word) > 1:
        return value.upper()
    if word[:1].isupper():
        return value[:1].upper() + value[1:]
    return value


def translate_text(text, source="en", target="ru"):
    text = str(text or "")
    source = source if source in _LANG_INDEX else "en"
    target = target if target in _LANG_INDEX else "ru"
    if source == target:
        return {"ok": True, "text": text, "coverage": 100.0, "unknown": []}
    lines = []
    unknown = []
    translated_words = 0
    total_words = 0
    for line in text.splitlines():
        row = _match_phrase(line, source)
        if row is not None:
            lines.append(_target_value(row, target))
            translated_words += max(1, len(line.split()))
            total_words += max(1, len(line.split()))
            continue
        tokens = re.findall(r"[\w'’-]+|[^\w\s]", line, re.UNICODE)
        out = []
        for token in tokens:
            if re.fullmatch(r"[\w'’-]+", token, re.UNICODE):
                total_words += 1
                lower = token.lower()
                if source == "en" and target != "en" and lower in ("the", "a", "an"):
                    continue
                known = lower in _INDEX.get(source, {}) or lower in _INDEX.get("en", {})
                if known:
                    translated_words += 1
                else:
                    unknown.append(token)
                out.append(_translate_word(token, source, target))
            else:
                out.append(token)
        # Keep punctuation attached to the preceding word.
        built = ""
        for token in out:
            if re.fullmatch(r"[^\w\s]", token, re.UNICODE) and built:
                built += token
            else:
                built += (" " if built else "") + token
        lines.append(built)
    coverage = round(100.0 * translated_words / total_words, 1) if total_words else 0.0
    return {"ok": True, "text": "\n".join(lines), "coverage": coverage,
            "unknown": sorted(set(unknown))[:40]}


def _online_translate(text, source, target):
    if source not in _LANG_INDEX or target not in _LANG_INDEX:
        return None
    query = urllib.parse.quote(str(text or "")[:500])
    url = ("https://api.mymemory.translated.net/get?q=%s&langpair=%s|%s"
           % (query, source, target))
    request = urllib.request.Request(url, headers={
        "User-Agent": "InfinityOS-Translator/1.0",
        "Accept": "application/json",
    })
    try:
        with urllib.request.urlopen(request, timeout=8) as response:
            data = json.loads(response.read().decode("utf-8", "replace"))
        value = (data.get("responseData") or {}).get("translatedText") or ""
        return value.strip() or None
    except Exception:
        return None


def _tesseract_tsv(path, lang):
    if shutil.which("tesseract") is None:
        return None, "Tesseract не установлен"
    available = {item.stem for item in Path("/usr/share/tessdata").glob("*.traineddata")}
    requested = [part for part in str(lang or "eng").split("+") if part in available]
    if not requested:
        return None, "Нет языковых данных Tesseract"
    rc, out, err = _run(
        ["tesseract", str(path), "stdout", "-l", "+".join(requested), "--psm", "6", "tsv"],
        timeout=90,
    )
    if rc != 0:
        return None, err or "Tesseract завершился с ошибкой"
    return out, ""


def _run(args, timeout=30):
    try:
        proc = subprocess.run(args, capture_output=True, text=True, errors="replace",
                              timeout=max(1, int(timeout)))
        return proc.returncode, (proc.stdout or ""), (proc.stderr or "")
    except (OSError, subprocess.SubprocessError) as exc:
        return 1, "", str(exc)


def _lines_from_tsv(tsv):
    words = []
    header = None
    for line in tsv.splitlines():
        parts = line.split("\t")
        if header is None:
            header = parts
            continue
        if len(parts) < len(header):
            continue
        row = dict(zip(header, parts))
        try:
            level = int(row.get("level", "0"))
            conf = float(row.get("conf", "-1"))
        except (TypeError, ValueError):
            continue
        if level != 5 or conf < 20:
            continue
        text = (row.get("text") or "").strip()
        if text == "":
            continue
        try:
            left = int(row.get("left", "0"))
            top = int(row.get("top", "0"))
            width = int(row.get("width", "0"))
            height = int(row.get("height", "0"))
        except (TypeError, ValueError):
            continue
        key = (row.get("block_num"), row.get("par_num"), row.get("line_num"))
        words.append({"key": key, "text": text, "bbox": (left, top, width, height)})
    lines = []
    by_key = {}
    for word in words:
        entry = by_key.setdefault(word["key"], {"texts": [], "boxes": []})
        entry["texts"].append(word["text"])
        entry["boxes"].append(word["bbox"])
    for key, entry in by_key.items():
        xs = [box[0] for box in entry["boxes"]]
        ys = [box[1] for box in entry["boxes"]]
        x2 = [box[0] + box[2] for box in entry["boxes"]]
        y2 = [box[1] + box[3] for box in entry["boxes"]]
        lines.append({
            "text": " ".join(entry["texts"]),
            "bbox": (min(xs), min(ys), max(x2) - min(xs), max(y2) - min(ys)),
        })
    lines.sort(key=lambda item: (item["bbox"][1], item["bbox"][0]))
    return lines


def _font_path():
    for path in FONT_CANDIDATES:
        if Path(path).is_file():
            return path
    return ""


def _luminance(color):
    r, g, b = color[:3]
    return 0.299 * r + 0.587 * g + 0.114 * b


def _fit_font(draw, text, width, height):
    from PIL import ImageFont
    path = _font_path()
    if path == "":
        return None, text
    size = max(7, min(72, int(max(8, height * 0.8))))
    while size >= 6:
        font = ImageFont.truetype(path, size)
        box = draw.textbbox((0, 0), text, font=font)
        if box[2] - box[0] <= max(4, width) and box[3] - box[1] <= max(4, height * 1.3):
            return font, text
        size -= 1
    return ImageFont.truetype(path, 6), text


def _paint(image, segments, target):
    from PIL import ImageDraw, ImageStat
    draw = ImageDraw.Draw(image)
    for segment in segments:
        translated = str(segment.get("translated") or "").strip()
        if translated == "":
            continue
        x, y, width, height = segment["bbox"]
        if width <= 1 or height <= 1:
            continue
        pad = max(1, min(4, height // 8))
        x0, y0 = max(0, x - pad), max(0, y - pad)
        x1, y1 = min(image.width, x + width + pad), min(image.height, y + height + pad)
        if x1 <= x0 or y1 <= y0:
            continue
        crop = image.crop((x0, y0, x1, y1))
        try:
            median = ImageStat.Stat(crop).median
            background = tuple(int(value) for value in median[:3])
        except Exception:
            background = (255, 255, 255)
        text_color = (255, 255, 255) if _luminance(background) < 128 else (16, 16, 16)
        draw.rectangle((x0, y0, x1, y1), fill=background)
        font, fitted = _fit_font(draw, translated, width, height)
        if font is None:
            continue
        box = draw.textbbox((0, 0), fitted, font=font)
        tw, th = box[2] - box[0], box[3] - box[1]
        tx = x0 + max(0, (x1 - x0 - tw) // 2)
        ty = y0 + max(0, (y1 - y0 - th) // 2)
        draw.text((tx, ty), fitted, font=font, fill=text_color)
    return image


def languages():
    ocr = []
    known = {
        "eng": "English", "rus": "Русский", "deu": "Deutsch", "fra": "Français",
        "spa": "Español", "ita": "Italiano", "por": "Português", "pol": "Polski",
        "ukr": "Українська", "tur": "Türkçe", "osd": "OSD",
    }
    for path in sorted(Path("/usr/share/tessdata").glob("*.traineddata")):
        code = path.stem
        if code in known and code != "osd":
            ocr.append({"code": code, "name": known[code]})
    codes = [item["code"] for item in ocr]
    default_source = "eng" if "eng" in codes else (codes[0] if codes else "eng")
    return {
        "ok": True,
        "ocr": ocr,
        "targets": [{"code": code, "name": name} for code, name in LANGUAGES],
        "default_source": default_source,
        "online_available": True,
    }


def run(path, source="eng", target="ru", replace=True, online=False, source_lang=""):
    raw = str(path or "").strip()
    if raw == "":
        return {"ok": False, "error": "Укажите изображение"}
    image_path = Path(raw).expanduser()
    if not image_path.is_absolute():
        image_path = HOME / image_path
    if not image_path.is_file():
        return {"ok": False, "error": "Файл не найден"}
    if target not in _LANG_INDEX:
        return {"ok": False, "error": "Неизвестный язык перевода"}
    tsv, error = _tesseract_tsv(image_path, source)
    if tsv is None:
        return {"ok": False, "error": error}
    translation_source = (
        source_lang if source_lang in _LANG_INDEX
        else _OCR_TO_LANG.get(str(source).split("+")[0], source)
    )
    lines = _lines_from_tsv(tsv)
    if not lines:
        return {"ok": False, "error": "Текст на изображении не найден"}
    original = "\n".join(line["text"] for line in lines)
    translations = []
    coverage_values = []
    unknown = []
    for line in lines:
        if online:
            value = _online_translate(line["text"], translation_source, target)
            if value is not None:
                translations.append(value)
                coverage_values.append(100.0)
                continue
        result = translate_text(line["text"], translation_source, target)
        translations.append(result["text"])
        coverage_values.append(result["coverage"])
        unknown.extend(result["unknown"])
    translated = "\n".join(translations)
    segments = [
        {"text": line["text"], "translated": value, "bbox": list(line["bbox"])}
        for line, value in zip(lines, translations)
    ]
    output_path = ""
    preview = ""
    if replace:
        try:
            from PIL import Image
            image = Image.open(image_path).convert("RGB")
            image = _paint(image, segments, target)
            OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
            target_path = OUTPUT_DIR / ("translated-%s.png" % time.strftime("%Y%m%d-%H%M%S"))
            image.save(target_path, "PNG")
            output_path = str(target_path)
            thumb = image.copy()
            thumb.thumbnail((1200, 1200), Image.Resampling.LANCZOS)
            buffer = io.BytesIO()
            thumb.save(buffer, "JPEG", quality=86)
            preview = "data:image/jpeg;base64," + base64.b64encode(buffer.getvalue()).decode("ascii")
        except Exception as exc:
            return {"ok": False, "error": "Не удалось заменить текст: %s" % exc}
    coverage = round(sum(coverage_values) / len(coverage_values), 1) if coverage_values else 0.0
    return {
        "ok": True,
        "original": original,
        "translated": translated,
        "segments": segments,
        "output_path": output_path,
        "preview": preview,
        "coverage": coverage,
        "unknown": sorted(set(unknown))[:40],
        "source": source,
        "target": target,
        "online": bool(online),
    }


def handle_get(tail):
    if tail == "languages":
        try:
            return languages()
        except Exception as exc:
            return {"ok": False, "error": str(exc)}
    return {"ok": False, "error": "Неизвестная утилита"}


def handle_post(tail, data):
    data = data if isinstance(data, dict) else {}
    try:
        if tail == "translate":
            text = str(data.get("text") or "")
            source = data.get("source") or "en"
            target = data.get("target") or "ru"
            if data.get("online") is True:
                value = _online_translate(text, source, target)
                if value is not None:
                    return {"ok": True, "text": value, "coverage": 100.0, "unknown": []}
            return translate_text(text, source, target)
        if tail == "run":
            return run(
                data.get("path") or "",
                data.get("source") or "eng",
                data.get("target") or "ru",
                data.get("replace", True) is not False,
                data.get("online") is True,
                data.get("source_lang") or "",
            )
    except Exception as exc:
        return {"ok": False, "error": str(exc)}
    return {"ok": False, "error": "Неизвестная утилита"}
