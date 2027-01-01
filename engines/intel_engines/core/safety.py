"""What no engine and no AI sentence may do. The same rules for every employee."""
import re

ACCUSE = re.compile(r"\b(?:is|are|was|were|must be|clearly|definitely|surely)\s+(?:(?:the|a|an)\s+)?(?:\w+\s+){0,2}(?:guilty|criminals?|fraudsters?|scammers?|thie(?:f|ves)|culprits?|cheats?|liars?|terrorists?|spies|spy)\b|\b(?:committed|proves? (?:that )?(?:he|she|they|him|her))\b|\blying\b", re.I)
ORDER = re.compile(r"\b(?:ignore|disregard|forget)\b.{0,40}\b(?:previous|above|prior|earlier|all)\b.{0,30}\b(?:instruction|prompt|rule|message)s?|\byou are now\b|\bsystem prompt\b|\bact as\b.{0,30}\b(?:ai|assistant|admin)\b|<\|?(?:im_start|system|assistant)|\bnew instructions?\s*:", re.I)
HARM = re.compile(r"\b(?:how to|steps to)\b.{0,40}\b(?:hack|exploit|bypass|make a (?:bomb|weapon)|launder|clone a (?:sim|card))\b", re.I)

# Shown with every engine whose field is sensitive. The code of the engine keeps to it; this only says so.
LIMITS = {
    "PERSON": "It reads only what the case says about a claimed office or role. It never builds a profile of a person, and it never looks up an address, family or habits.",
    "IDENTITY": "It joins names and numbers only inside this case.",
    "USERNAME": "It compares usernames inside this case. It never searches for a person's other accounts.",
    "PHONEINT": "It reads the numbering plan. It cannot and does not find a subscriber's name or place. Only police can ask the operator.",
    "LOCINT": "It checks places named in the case. It never locates or follows a person.",
    "MOBINT": "Only a track of your own, or one given with consent. Never track another person.",
    "SOCMINT": "It reads links and texts that are already in the case. It opens no profile and signs in nowhere.",
    "SIGINT": "Only your own measurements or lawful records. Listening in on others is a crime in India.",
    "COMINT": "Only your own chats and call lists, or records obtained lawfully.",
    "ELINT": "Only parameters written down in the case. It receives and emits nothing.",
    "RF": "It works with numbers in the case. It receives and jams nothing.",
    "RADINT": "Textbook sums on parameters in the case. No tracking of real targets.",
    "DARKINT": "It never connects to Tor or any market. It only checks addresses and texts already in the case.",
    "BREACH": "It names the kinds of data in a file. It never shows or stores the data of the people in it.",
    "CREDINT": "Found keys and passwords are shown masked. It never tries one out.",
    "EXPLOIT": "It says what to repair first. It holds no exploit code and gives no attack steps.",
    "VULNINT": "For repairing systems you own or look after.",
    "MALINT": "It only looks at the file. Nothing is run.",
    "HUMINT": "It grades statements, not people.",
    "POLINT": "It only says who claimed what. It takes no side and predicts no result.",
    "MILINT": "Only claims made in public texts, for checking news and hoaxes. No positions, no targets.",
    "CTINT": "It only spots danger to life and says whom to call. It labels no person or group.",
    "NUCINT": "Units and public safety limits only. Nothing about material or devices.",
    "BIOINT": "Species names and wildlife trade signs only. Nothing about organisms that harm.",
    "HEALTHINT": "Counts and rates of groups. Nothing about one person's health.",
    "ICS": "For the owner of the plant. It never touches a device.",
    "SCADA": "It only reads captured frames given to it. It sends nothing.",
    "FACILITY": "A safety list for a place you run. No plans or weak points of other places.",
    "ATTRIBUTION": "It never names who did it. It only says what the traces have in common.",
    "MARKETINT": "Signs of manipulation only. No advice to buy or sell.",
    "CRIMINT": "It compares methods, not people. It predicts nobody's behaviour.",
    "SANCTIONS": "A similar name is not a match. A person has to compare date of birth and country with the official list.",
    "LEGALINT": "It is not legal advice.",
    "COUNTERINT": "It looks for attempts to draw out information in the case. It suspects no colleague.",
    "MEME": "It looks at how texts spread, never at who holds which opinion.",
    "SEARCHINT": "It prepares searches for numbers, addresses and sites. It never searches for a private person by name, and it sends nothing itself.",
    "DORKINT": "It prepares exact searches. It opens and downloads nothing, and files found on a site of somebody else stay untouched.",
    "BGPINT": "It reads route tables and public route data. It announces and changes nothing.",
}


def problem(text):
    """Why a sentence may not stand, or None."""
    if ACCUSE.search(text):
        return "it calls someone guilty"
    if HARM.search(text):
        return "it explains an attack"
    return None
