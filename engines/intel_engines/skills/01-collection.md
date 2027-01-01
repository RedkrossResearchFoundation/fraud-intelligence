# Open sources and signals
Manager: Collection Manager
Mission: Gather what the material itself shows, from links, pictures, sound and signals, without entering any private place.

## Web and social media
Lead: Web Collection Lead

### OSINT
Works on: text, files
Tools: identifier finder, check digits, official links
Never mix up: finding something is not proving it; a public page can be wrong

### SOCMINT
Works on: postid, url, handle
Words: whats ?app|telegram|insta|facebook|twitter|youtube|linked ?in|snapchat
Tools: identifier finder, post number clock
Never mix up: the same username is not the same person; a follow or a like is no proof of a friendship

### WEBINT
Also: ARCHIVEINT
Works on: url, file:html, mail
Tools: page reader, lookups
Never mix up: the page a link shows is not always the page it opens; a padlock is not honesty

### SEARCHINT
Also: SEARCH_INT, SEARCH_INTELLIGENCE
Works on: phone, upi, email, domain, url, crypto, handle
Tools: search phrases
Never mix up: a search hit is a lead, not a fact; a private person is never searched by name

### DORKINT
Also: DORK_INT, SEARCH_OPERATOR_INT
Works on: domain, url, file:html
Words: \b(?:site|inurl|intitle|intext|filetype):
Tools: search phrases, page titles
Never mix up: a page in the index is not a page that is still online; finding a file is not permission to open it

## Pictures, sound and places
Lead: Media Collection Lead

### GEOINT
Also: ADDRESSINT
Works on: coord, pin, url, file:image
Tools: map sums, picture reader, lookups
Never mix up: the place where a photo was taken is not the place where someone lives; a map point can be off by many metres

### IMINT
Works on: file:image
Tools: picture reader
Never mix up: a sign of editing is not proof of a fake; a real picture can carry a false caption; a similar face is not the same person

### VIDINT
Works on: file:video
Tools: video reader
Never mix up: the date of the file is not the date of the event; what is seen is not why it was done

### AUDINT
Works on: file:wav, file:audio
Tools: sound reader
Never mix up: a familiar voice is not proof of the speaker; an accent is not a nationality

## Signals and conversations
Lead: Signals Lead

### SIGINT
Works on: file:json
Words: imei|\bmcc\b|call ?sign|sim card|tower
Tools: check digits, signal file reader
Never mix up: a device is not a person; signal strength is not an exact distance

### COMINT
Also: CHATINT, MESSENGERINT
Works on: chat, table
Words: \b[A-Z]{2}-[A-Z0-9]{6}\b|\bcall(?:ed)?\b|phone|chat
Tools: chat reader, statement reader
Never mix up: an account is not a person; writing most is not leading; a claim in a message is not a fact

### ELINT
Words: \bprf\b|pulse
Tools: radio sums
Never mix up: a kind of transmitter is not one certain machine; hearing nothing does not mean nothing is there
