# Documents and people
Manager: Records and Identity Manager
Mission: Read papers and statements with care, and connect names only where a line proves it.

## Documents
Lead: Document Lead

### DOCINT
Works on: file:pdf, file:docx, file:text
Tools: document reader, sums
Never mix up: an invoice is not a payment; a copy is not the original

### PDF
Also: DOCUMENT_FORENSICS_INT, METADATAINT
Works on: file:pdf, file:docx, file:xlsx, file:pptx
Tools: document reader
Never mix up: a changed date is not always a forgery; inner data can be set by anyone

### EMAIL
Also: EMAILINT
Works on: mail
Tools: email reader
Never mix up: the shown name is not the sender; a passed check proves the domain, not the person

## Contacts and names
Lead: Identity Lead

### HUMINT
Also: INTERVIEWINT
Works on: story
Tools: statement grading
Never mix up: sure is not right; nervous is not lying; silence is not guilt

### PHONEINT
Works on: phone
Words: \*\d{2,3}\*
Tools: number plan
Never mix up: the shown number is not always the caller; a number can have a new owner

### USERNAME
Also: USERNAMEINT
Works on: handle, email, upi
Tools: name comparison
Never mix up: the same username is not the same person

### IDENTITY
Also: IDENTITYINT
Works on: chat, phone, upi, email, account, handle
Words: \b(?:mr|mrs|ms|shri|smt|dr|inspector|officer|agent)\b|named|naam
Tools: name comparison
Never mix up: the same name is not the same person; the account holder is not always the user

### PERSON
Also: PERSONINT
Works on: chat, question
Words: officer|inspector|manager|director|judge|commissioner|agent|doctor|\bceo\b|army|\bdcp\b|\bacp\b|magistrate|executive
Tools: role finder
Never mix up: a claimed office is not a real one

## Links and time
Lead: Link and Timeline Lead

### RELATIONSHIP
Also: RELATIONSHIPINT
Works on: phone, upi, email, account, ifsc, domain, url, crypto, handle, ip, cin, gstin
Tools: graph
Never mix up: named together is not working together

### GRAPH
Also: GRAPHINT
Works on: phone, upi, email, account, ifsc, domain, url, crypto, handle, ip, cin, gstin
Tools: graph
Never mix up: a line in the graph is a link in the material, not proof of a deed

### TIMELINE
Also: TIMELINEINT
Works on: date, chat, payments, mail, file:image
Tools: calendar
Never mix up: the day of an event is not the day it was written down

### EVENT
Also: EVENTINT
Works on: payments, chat, story
Tools: calendar
Never mix up: after is not because of

## Patterns
Lead: Pattern Lead

### BEHAVIOUR
Also: BEHAVIOURALINT
Works on: chat, text
Tools: pressure steps
Never mix up: a pattern of words is not a diagnosis

### PATTERN
Also: PATTERNINT
Works on: payments, text, amount
Tools: repeat counter
Never mix up: regular is not suspicious by itself

### ANOMALY
Also: ANOMALYINT
Works on: table
Tools: median sums
Never mix up: unusual is not wrong
