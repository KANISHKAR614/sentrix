"""English / Tamil templates for EVERY text the API generates.

No online translation: each generated string is built from a *_en and a *_ta template here.
Words quoted from the user's input are inserted unchanged, inside quotes.
"""
from __future__ import annotations

VERDICTS = {
    "scam": {"en": "Likely scam", "ta": "மோசடி எச்சரிக்கை"},
    "suspicious": {"en": "Suspicious", "ta": "சந்தேகமானது"},
    "safe": {"en": "Likely safe", "ta": "பாதுகாப்பானது"},
}

SUBJECT = {
    "message": {"en": "This message", "ta": "இந்த செய்தி"},
    "url": {"en": "This link", "ta": "இந்த இணைப்பு"},
}

# {subject} {pct} {reasons}
EXPLANATION = {
    "scam": {"en": "{subject_en} is likely a scam ({pct}%). Reasons: {reasons_en}.",
             "ta": "{subject_ta} மோசடியாக இருக்க வாய்ப்பு அதிகம் ({pct}%). காரணங்கள்: {reasons_ta}."},
    "suspicious": {"en": "{subject_en} looks suspicious ({pct}%). Reasons: {reasons_en}.",
                   "ta": "{subject_ta} சந்தேகமானதாக உள்ளது ({pct}%). காரணங்கள்: {reasons_ta}."},
    "safe": {"en": "{subject_en} is likely safe (scam probability {pct}%).",
             "ta": "{subject_ta} பாதுகாப்பானதாக இருக்க வாய்ப்பு அதிகம் (மோசடி நிகழ்தகவு {pct}%)."},
}
NO_REASONS = {"en": "model score only", "ta": "மாதிரி மதிப்பெண் மட்டும்"}

PROBABILITY_RULE = {
    "en": "Score = message probability plus fixed adjustments: risky non-official link up to +40, official brand link −25, "
          "brand/link mismatch +30, DLT business sender −10, personal number claiming to be a bank/telecom/government +20, "
          "shortened link at least 50, bank/brand claim with a WhatsApp number +25; clipped to 0–100. ≥70% = Likely scam, 40–70% = Suspicious, <40% = Likely safe.",
    "ta": "மதிப்பெண் = செய்தி நிகழ்தகவு மற்றும் நிலையான சரிசெய்தல்கள்: அதிகாரப்பூர்வமற்ற ஆபத்தான இணைப்பு அதிகபட்சம் +40, "
          "அதிகாரப்பூர்வ பிராண்ட் இணைப்பு −25, பிராண்ட்/இணைப்பு பொருந்தாமை +30, DLT வணிக அனுப்புநர் −10, வங்கி/தொலைத்தொடர்பு/அரசு "
          "எனக் கூறும் தனிப்பட்ட எண் +20, சுருக்கப்பட்ட இணைப்பு குறைந்தது 50, வங்கி/பிராண்ட் எனக் கூறி வாட்ஸ்அப் எண் +25; 0–100 வரம்பில். ≥70% = மோசடி எச்சரிக்கை, 40–70% = சந்தேகமானது, <40% = பாதுகாப்பானது.",
}

TAMIL_LIMITED = {
    "en": "Model is trained mainly on English data – Tamil results are less reliable. "
          "Tamil keyword rules were given extra weight (60% rules, 40% model) for this message.",
    "ta": "மாதிரி பெரும்பாலும் ஆங்கில தரவில் பயிற்சி பெற்றது – தமிழ் முடிவுகள் குறைவான நம்பகத்தன்மை கொண்டவை. "
          "இந்த செய்திக்கு தமிழ் முக்கியச்சொல் விதிகளுக்கு கூடுதல் எடை (60% விதிகள், 40% மாதிரி) வழங்கப்பட்டது.",
}

DISCLAIMER = {
    "en": "SENTRIX gives a machine-learning probability, not a guarantee. Never share OTPs, passwords or bank "
          "details. When in doubt, contact the organisation through its official number or website. "
          "Your text was analysed in memory and not stored.",
    "ta": "SENTRIX ஒரு இயந்திரக் கற்றல் நிகழ்தகவை மட்டுமே தருகிறது, உத்தரவாதம் அல்ல. ஓடிபி, கடவுச்சொல் அல்லது வங்கி "
          "விவரங்களை ஒருபோதும் பகிர வேண்டாம். சந்தேகம் இருந்தால், அதிகாரப்பூர்வ எண் அல்லது இணையதளம் மூலம் "
          "நிறுவனத்தைத் தொடர்பு கொள்ளுங்கள். உங்கள் உரை நினைவகத்தில் மட்டுமே பகுப்பாய்வு செய்யப்பட்டது, சேமிக்கப்படவில்லை.",
}

# kind -> label, reason (short phrase for the verdict sentence), detail template ({terms} = quoted input words)
EVIDENCE = {
    "urgency": {
        "label_en": "Urgency wording", "label_ta": "அவசர வார்த்தைகள்",
        "reason_en": "urgency wording", "reason_ta": "அவசர வார்த்தைகள்",
        "detail_en": "Pressure to act fast: {terms}", "detail_ta": "விரைவாக செயல்பட அழுத்தம்: {terms}"},
    "credentials": {
        "label_en": "KYC / OTP / password request", "label_ta": "KYC / ஓடிபி / கடவுச்சொல் கோரிக்கை",
        "reason_en": "KYC request", "reason_ta": "KYC கோரிக்கை",
        "detail_en": "Asks for personal or login details: {terms}",
        "detail_ta": "தனிப்பட்ட அல்லது உள்நுழைவு விவரங்களைக் கேட்கிறது: {terms}"},
    "money": {
        "label_en": "Money or prize lure", "label_ta": "பணம் அல்லது பரிசு ஆசை",
        "reason_en": "money lure", "reason_ta": "பண ஆசை",
        "detail_en": "Promises money, prizes or rewards: {terms}",
        "detail_ta": "பணம், பரிசு அல்லது வெகுமதி வாக்குறுதி: {terms}"},
    "threat": {
        "label_en": "Block / suspend threat", "label_ta": "முடக்கம் / இடைநீக்க அச்சுறுத்தல்",
        "reason_en": "account-block threat", "reason_ta": "கணக்கு முடக்க அச்சுறுத்தல்",
        "detail_en": "Threatens to block, suspend or fine you: {terms}",
        "detail_ta": "முடக்குவதாக, நிறுத்துவதாக அல்லது அபராதம் விதிப்பதாக அச்சுறுத்துகிறது: {terms}"},
    "delivery": {
        "label_en": "Parcel / delivery fee", "label_ta": "பார்சல் / டெலிவரி கட்டணம்",
        "reason_en": "delivery-fee request", "reason_ta": "டெலிவரி கட்டண கோரிக்கை",
        "detail_en": "Mentions a parcel or a fee to release it: {terms}",
        "detail_ta": "பார்சல் அல்லது அதை விடுவிக்க கட்டணம் குறிப்பிடுகிறது: {terms}"},
    "job": {
        "label_en": "Job / work-from-home offer", "label_ta": "வேலை / வீட்டிலிருந்து வேலை வாய்ப்பு",
        "reason_en": "job offer lure", "reason_ta": "வேலை வாய்ப்பு ஆசை",
        "detail_en": "Unsolicited job or easy-earning offer: {terms}",
        "detail_ta": "கோரப்படாத வேலை அல்லது எளிய வருமான வாய்ப்பு: {terms}"},
    "link": {
        "label_en": "Link present", "label_ta": "இணைப்பு உள்ளது",
        "reason_en": "contains a link", "reason_ta": "இணைப்பு உள்ளது",
        "detail_en": "The message contains link(s): {terms}", "detail_ta": "செய்தியில் இணைப்பு(கள்) உள்ளன: {terms}"},
    "phone": {
        "label_en": "Phone number present", "label_ta": "தொலைபேசி எண் உள்ளது",
        "reason_en": "phone number", "reason_ta": "தொலைபேசி எண்",
        "detail_en": "The message asks you to call or text a number (masked): {terms}",
        "detail_ta": "ஒரு எண்ணை அழைக்க அல்லது செய்தி அனுப்ப கேட்கிறது (மறைக்கப்பட்டது): {terms}"},
    "model_terms": {
        "label_en": "Words the model links to scams", "label_ta": "மோசடியுடன் மாதிரி தொடர்புபடுத்தும் சொற்கள்",
        "reason_en": "scam-like wording", "reason_ta": "மோசடி போன்ற சொற்கள்",
        "detail_en": "Top contributing terms (TF-IDF × model weight): {terms}",
        "detail_ta": "அதிக பங்களிக்கும் சொற்கள் (TF-IDF × மாதிரி எடை): {terms}"},
    "url_ip": {
        "label_en": "Raw IP address as host", "label_ta": "முகவரியாக நேரடி IP எண்",
        "reason_en": "IP-address link", "reason_ta": "IP முகவரி இணைப்பு",
        "detail_en": "The link points to a bare IP address instead of a domain name: {terms}",
        "detail_ta": "இணைப்பு டொமைன் பெயருக்கு பதிலாக நேரடி IP முகவரியை சுட்டுகிறது: {terms}"},
    "url_shortener": {
        "label_en": "Uses a link shortener", "label_ta": "இணைப்பு சுருக்கியைப் பயன்படுத்துகிறது",
        "reason_en": "shortened link", "reason_ta": "சுருக்கப்பட்ட இணைப்பு",
        "detail_en": "The real destination is hidden behind a shortener: {terms}",
        "detail_ta": "உண்மையான இலக்கு சுருக்கிக்குப் பின்னால் மறைக்கப்பட்டுள்ளது: {terms}"},
    "url_no_https": {
        "label_en": "No HTTPS", "label_ta": "HTTPS இல்லை",
        "reason_en": "no HTTPS", "reason_ta": "HTTPS இல்லை",
        "detail_en": "The link does not use a secure (https) connection: {terms}",
        "detail_ta": "இணைப்பு பாதுகாப்பான (https) இணைப்பைப் பயன்படுத்தவில்லை: {terms}"},
    "url_suspicious_word": {
        "label_en": "Suspicious keyword in link", "label_ta": "இணைப்பில் சந்தேகமான சொல்",
        "reason_en": "suspicious link", "reason_ta": "சந்தேகமான இணைப்பு",
        "detail_en": "Suspicious keyword: {terms}", "detail_ta": "சந்தேகமான சொல்: {terms}"},
    "url_suspicious_tld": {
        "label_en": "Risky domain ending", "label_ta": "ஆபத்தான டொமைன் முடிவு",
        "reason_en": "risky domain ending", "reason_ta": "ஆபத்தான டொமைன் முடிவு",
        "detail_en": "The domain ends in a TLD often used for abuse: {terms}",
        "detail_ta": "டொமைன் அடிக்கடி தவறாகப் பயன்படுத்தப்படும் முடிவைக் கொண்டுள்ளது: {terms}"},
    "url_long": {
        "label_en": "Very long link", "label_ta": "மிக நீண்ட இணைப்பு",
        "reason_en": "very long link", "reason_ta": "மிக நீண்ட இணைப்பு",
        "detail_en": "The link is unusually long ({terms} characters)",
        "detail_ta": "இணைப்பு வழக்கத்திற்கு மாறாக நீளமானது ({terms} எழுத்துகள்)"},
    "url_many_subdomains": {
        "label_en": "Many subdomains", "label_ta": "பல துணை டொமைன்கள்",
        "reason_en": "many subdomains", "reason_ta": "பல துணை டொமைன்கள்",
        "detail_en": "The host has {terms} subdomain levels, a common disguise",
        "detail_ta": "முகவரியில் {terms} துணை டொமைன் நிலைகள் உள்ளன, இது பொதுவான மாறுவேடம்"},
    "url_hyphens": {
        "label_en": "Hyphenated look-alike domain", "label_ta": "இணைப்புக்குறி கொண்ட போலி டொமைன்",
        "reason_en": "look-alike domain", "reason_ta": "போலி டொமைன்",
        "detail_en": "The address has {terms} hyphens, typical of fake brand domains",
        "detail_ta": "முகவரியில் {terms} இணைப்புக்குறிகள் உள்ளன, போலி பிராண்ட் டொமைன்களுக்கு வழக்கமானது"},
    "url_many_special": {
        "label_en": "Many special characters", "label_ta": "பல சிறப்பு எழுத்துகள்",
        "reason_en": "obfuscated link", "reason_ta": "மறைக்கப்பட்ட இணைப்பு",
        "detail_en": "The link has {terms} special characters (@ ? = % & ~)",
        "detail_ta": "இணைப்பில் {terms} சிறப்பு எழுத்துகள் (@ ? = % & ~) உள்ளன"},
    "url_model": {
        "label_en": "Suspicious link", "label_ta": "சந்தேகமான இணைப்பு",
        "reason_en": "suspicious link", "reason_ta": "சந்தேகமான இணைப்பு",
        "detail_en": "URL model probability {terms}% for {url}",
        "detail_ta": "{url} க்கான இணைப்பு மாதிரி நிகழ்தகவு {terms}%"},
}
EVIDENCE.update({
    "official_link": {
        "label_en": "Official website link", "label_ta": "அதிகாரப்பூர்வ இணையதள இணைப்பு",
        "reason_en": "official link", "reason_ta": "அதிகாரப்பூர்வ இணைப்பு",
        "detail_en": "Link goes to the official {brand} website ({domain})",
        "detail_ta": "இணைப்பு அதிகாரப்பூர்வ {brand} இணையதளத்திற்குச் செல்கிறது ({domain})"},
    "brand_mismatch": {
        "label_en": "Brand does not match the link", "label_ta": "பிராண்டும் இணைப்பும் பொருந்தவில்லை",
        "reason_en": "brand/link mismatch", "reason_ta": "பிராண்ட்/இணைப்பு பொருந்தாமை",
        "detail_en": "Claims to be {brand} but links to {domain}",
        "detail_ta": "{brand} எனக் கூறுகிறது, ஆனால் {domain} க்கு இணைக்கிறது"},
    "sender_dlt": {
        "label_en": "Registered business sender", "label_ta": "பதிவுசெய்யப்பட்ட வணிக அனுப்புநர்",
        "reason_en": "registered sender", "reason_ta": "பதிவுசெய்யப்பட்ட அனுப்புநர்",
        "detail_en": "Sent from a DLT business header ({sender}). Sender names can sometimes be faked — this is evidence, not proof.",
        "detail_ta": "DLT வணிகத் தலைப்பிலிருந்து அனுப்பப்பட்டது ({sender}). அனுப்புநர் பெயர்கள் சில நேரங்களில் போலியாக இருக்கலாம் — இது சான்று, உறுதி அல்ல."},
    "sender_mobile": {
        "label_en": "Personal number posing as an organisation", "label_ta": "நிறுவனமாக நடிக்கும் தனிப்பட்ட எண்",
        "reason_en": "personal-number sender", "reason_ta": "தனிப்பட்ட எண் அனுப்புநர்",
        "detail_en": "Claims to be a {category} but was sent from a personal mobile number ({sender})",
        "detail_ta": "{category} எனக் கூறுகிறது, ஆனால் தனிப்பட்ட மொபைல் எண்ணிலிருந்து ({sender}) அனுப்பப்பட்டது"},
})
EVIDENCE.update({
    "whatsapp_chat": {
        "label_en": "WhatsApp chat link", "label_ta": "வாட்ஸ்அப் அரட்டை இணைப்பு",
        "reason_en": "WhatsApp chat link", "reason_ta": "வாட்ஸ்அப் அரட்டை இணைப்பு",
        "detail_en": "Opens a WhatsApp chat with a number: {terms}",
        "detail_ta": "ஒரு எண்ணுடன் வாட்ஸ்அப் அரட்டையைத் திறக்கிறது: {terms}"},
    "whatsapp_claim": {
        "label_en": "Asks you to message a WhatsApp number", "label_ta": "வாட்ஸ்அப் எண்ணுக்கு செய்தி அனுப்பச் சொல்கிறது",
        "reason_en": "asks to message a WhatsApp number", "reason_ta": "வாட்ஸ்அப் எண்ணுக்கு செய்தி அனுப்பச் சொல்கிறது",
        "detail_en": "Claims to be {who} but asks you to message a WhatsApp number",
        "detail_ta": "{who} எனக் கூறுகிறது, ஆனால் வாட்ஸ்அப் எண்ணுக்கு செய்தி அனுப்பச் சொல்கிறது"},
})
CATEGORY = {"bank": {"en": "bank", "ta": "வங்கி"}, "telecom": {"en": "telecom operator", "ta": "தொலைத்தொடர்பு நிறுவனம்"},
            "government": {"en": "government office", "ta": "அரசு அலுவலகம்"}}
# kinds whose terms are named values rather than quoted words
NAMED_TERMS = {"official_link": ("brand", "domain"), "brand_mismatch": ("brand", "domain"),
               "sender_dlt": ("sender",), "sender_mobile": ("sender", "category"), "whatsapp_claim": ("who",)}

# order in which reasons appear in the verdict sentence (legitimacy evidence – official_link, sender_dlt – is never a reason)
REASON_PRIORITY = ["brand_mismatch", "whatsapp_claim", "sender_mobile", "urgency", "credentials", "threat", "money", "delivery", "job", "url_model", "url_ip",
                   "url_shortener", "url_suspicious_word", "url_suspicious_tld", "phone", "model_terms"]

GRAPH = {
    "message": {"en": "Message", "ta": "செய்தி"},
    "report": {"en": "Report", "ta": "அறிக்கை"},
    "assessment": {"en": "Assessment: {verdict_en} · {pct}%", "ta": "மதிப்பீடு: {verdict_ta} · {pct}%"},
    "edges": {
        "contains": {"en": "contains", "ta": "கொண்டுள்ளது"},
        "hosted_on": {"en": "hosted on", "ta": "இயங்கும் டொமைன்"},
        "evidence": {"en": "evidence", "ta": "சான்று"},
        "scored_by": {"en": "scored by", "ta": "மதிப்பிடப்பட்டது"},
        "summarised_in": {"en": "summarised in", "ta": "சுருக்கப்பட்டது"},
    },
}

REPORT = {
    "en": "{explanation} Message model: {msg_pct}. Links analysed: {n_urls}. Evidence items: {n_ev}. {rule}",
    "ta": "{explanation} செய்தி மாதிரி: {msg_pct}. பகுப்பாய்வு செய்த இணைப்புகள்: {n_urls}. சான்றுகள்: {n_ev}. {rule}",
    "not_applicable": {"en": "not used (link only)", "ta": "பயன்படுத்தப்படவில்லை (இணைப்பு மட்டும்)"},
}

ERRORS = {
    "EMPTY_INPUT": {"en": "Please paste a message or a URL to analyse.",
                    "ta": "பகுப்பாய்வு செய்ய ஒரு செய்தி அல்லது இணைப்பை ஒட்டவும்."},
    "INPUT_TOO_LONG": {"en": "Input is longer than 5000 characters.",
                       "ta": "உள்ளீடு 5000 எழுத்துகளை விட நீளமானது."},
    "INVALID_URL": {"en": "This does not look like a single URL. Use the Message tab for text.",
                    "ta": "இது ஒரு தனி இணைப்பாகத் தெரியவில்லை. உரைக்கு செய்தி தாவலைப் பயன்படுத்தவும்."},
    "VALIDATION_ERROR": {"en": "The request is not valid: {detail}",
                         "ta": "கோரிக்கை சரியானதல்ல: {detail}"},
    "RATE_LIMITED": {"en": "Too many requests – limit is 30 per minute. Please wait a moment.",
                     "ta": "அதிகமான கோரிக்கைகள் – நிமிடத்திற்கு 30 மட்டுமே. சிறிது நேரம் காத்திருக்கவும்."},
    "MODELS_MISSING": {"en": "Models are not trained yet. Run: python ml/train.py",
                       "ta": "மாதிரிகள் இன்னும் பயிற்சி பெறவில்லை. இயக்கவும்: python ml/train.py"},
    "TRANSLATION_UNAVAILABLE": {
        "en": "This message is in {language}. SENTRIX analyses it by translating it to English first, but the "
              "translator is not available on this server, so it was not scored.",
        "ta": "இந்த செய்தி {language} மொழியில் உள்ளது. SENTRIX அதை முதலில் ஆங்கிலத்தில் மொழிபெயர்த்து பகுப்பாய்வு "
              "செய்கிறது, ஆனால் இந்த சேவையகத்தில் மொழிபெயர்ப்பி இல்லை, எனவே மதிப்பிடப்படவில்லை."},
    "TRANSLATOR_LOADING": {
        "en": "The translator is still loading. Please try again in a few seconds.",
        "ta": "மொழிபெயர்ப்பி இன்னும் ஏற்றப்படுகிறது. சில வினாடிகளில் மீண்டும் முயற்சிக்கவும்."},
    "TRANSLATION_FAILED": {
        "en": "The message could not be translated, so it was not scored. Please try again.",
        "ta": "செய்தியை மொழிபெயர்க்க முடியவில்லை, எனவே மதிப்பிடப்படவில்லை. மீண்டும் முயற்சிக்கவும்."},
    "NO_FILE": {"en": "No file was received.", "ta": "கோப்பு எதுவும் பெறப்படவில்லை."},
    "UNSUPPORTED_FILE_TYPE": {
        "en": "This file type is not supported. Use a .txt, .eml or .pdf file, or a PNG, JPG or WebP screenshot.",
        "ta": "இந்த கோப்பு வகை ஆதரிக்கப்படவில்லை. .txt, .eml அல்லது .pdf கோப்பு, அல்லது PNG, JPG, WebP ஸ்கிரீன்ஷாட்டைப் பயன்படுத்தவும்."},
    "FILE_TOO_LARGE": {"en": "The file is larger than {max_mb} MB. Crop the screenshot or use a smaller file.",
                       "ta": "கோப்பு {max_mb} MB ஐ விட பெரியது. ஸ்கிரீன்ஷாட்டை வெட்டவும் அல்லது சிறிய கோப்பைப் பயன்படுத்தவும்."},
    "FILE_UNREADABLE": {"en": "The file could not be read. It may be damaged.",
                        "ta": "கோப்பைப் படிக்க முடியவில்லை. அது சேதமடைந்திருக்கலாம்."},
    "PDF_ENCRYPTED": {"en": "This PDF is password-protected. Remove the password and try again.",
                      "ta": "இந்த PDF கடவுச்சொல்லால் பாதுகாக்கப்பட்டுள்ளது. கடவுச்சொல்லை நீக்கி மீண்டும் முயற்சிக்கவும்."},
    "IMAGE_TOO_LARGE": {"en": "This image is too large to read ({mp} megapixels; the limit is {max_mp}). Crop or shrink it.",
                        "ta": "இந்த படம் படிக்க மிகப் பெரியது ({mp} மெகாபிக்சல்; வரம்பு {max_mp}). வெட்டவும் அல்லது சிறிதாக்கவும்."},
    "EMPTY_EXTRACTION": {
        "en": "No text could be found in this file. Check that the screenshot is sharp and shows the message, or paste the text instead.",
        "ta": "இந்த கோப்பில் உரை எதுவும் கிடைக்கவில்லை. ஸ்கிரீன்ஷாட் தெளிவாக செய்தியைக் காட்டுகிறதா என்று சரிபார்க்கவும், அல்லது உரையை ஒட்டவும்."},
    "OCR_UNAVAILABLE": {
        "en": "Reading images needs Tesseract OCR, which is not installed on this server. Text, e-mail and text-PDF files still work.",
        "ta": "படங்களைப் படிக்க Tesseract OCR தேவை, இது இந்த சேவையகத்தில் நிறுவப்படவில்லை. உரை, மின்னஞ்சல், உரை-PDF கோப்புகள் இன்னும் செயல்படும்."},
    "EXTRACT_BUSY": {"en": "Too many files are being read right now. Please try again in a few seconds.",
                     "ta": "இப்போது பல கோப்புகள் படிக்கப்படுகின்றன. சில வினாடிகளில் மீண்டும் முயற்சிக்கவும்."},
    "OCR_TIMEOUT": {"en": "Reading this file took too long. Try a smaller or sharper image.",
                    "ta": "இந்த கோப்பைப் படிக்க அதிக நேரம் ஆனது. சிறிய அல்லது தெளிவான படத்தை முயற்சிக்கவும்."},
    "CONSENT_REQUIRED": {"en": "Please tick the consent box before sending a report.",
                         "ta": "அறிக்கையை அனுப்பும் முன் ஒப்புதல் பெட்டியைத் தேர்வு செய்யவும்."},
    "NOT_FOUND": {"en": "Not found.", "ta": "கிடைக்கவில்லை."},
    "INTERNAL": {"en": "Something went wrong on the server.", "ta": "சேவையகத்தில் ஏதோ தவறு நடந்தது."},
}

OBSIDIAN = {
    "en": {"masked_text": "Masked text", "links": "Links", "evidence": "Evidence", "verdict": "Verdict",
           "probability": "Probability", "domain_note": "Domain seen in SENTRIX analyses.",
           "evidence_note": "Evidence type detected by SENTRIX.", "summary": "Summary", "features": "Features",
           "disclaimer": "Disclaimer", "rule": "Scoring rule"},
    "ta": {"masked_text": "மறைக்கப்பட்ட உரை", "links": "இணைப்புகள்", "evidence": "சான்றுகள்", "verdict": "தீர்ப்பு",
           "probability": "நிகழ்தகவு", "domain_note": "SENTRIX பகுப்பாய்வுகளில் கண்ட டொமைன்.",
           "evidence_note": "SENTRIX கண்டறிந்த சான்று வகை.", "summary": "சுருக்கம்", "features": "அம்சங்கள்",
           "disclaimer": "பொறுப்புத் துறப்பு", "rule": "மதிப்பீட்டு விதி"},
}


def quote(terms: list[str]) -> str:
    return ", ".join(f'"{t}"' for t in terms)


def evidence_text(kind: str, terms, url: str = "") -> dict[str, str]:
    t = EVIDENCE[kind]
    filled = quote(terms) if isinstance(terms, list) else str(terms)
    named = {lang: dict(zip(NAMED_TERMS.get(kind, ()), terms if isinstance(terms, list) else [terms]))
             for lang in ("en", "ta")}
    for lang in ("en", "ta"):
        for k in ("category", "who"):
            if k in named[lang]:
                named[lang][k] = CATEGORY.get(named[lang][k], {}).get(lang, named[lang][k])
    return {
        "label_en": t["label_en"], "label_ta": t["label_ta"],
        "detail_en": t["detail_en"].format(terms=filled, url=url, **named["en"]),
        "detail_ta": t["detail_ta"].format(terms=filled, url=url, **named["ta"]),
    }


def reason(kind: str, lang: str) -> str:
    return EVIDENCE[kind][f"reason_{lang}"]
