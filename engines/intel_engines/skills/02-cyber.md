# Cyber
Manager: Cyber Intelligence Manager
Mission: Show how an attacker got in, what is still open, and what to close first.

## Threat picture
Lead: Threat Intelligence Lead

### CYBINT
Words: phishing|link|install|otp|password|encrypt|ransom|debited|transferred|remote|exploit|script|apk
Tools: attack steps
Never mix up: an indicator does not name an attacker; an attempt is not a success

### CTI
Works on: file:json, domain, url, ip, hash, email, crypto
Tools: threat list reader and writer
Never mix up: a campaign is not one attacker; two reports can copy the same source

### ACTOR
Also: THREATACTORINT, CAMPAIGNINT
Works on: domain, url, ip, hash, email, crypto, upi, package, file:apk, file:exe
Words: apt|bear|lazarus|lockbit|spider|ransomware|panda|kitten
Tools: name list
Never mix up: a group name in a message is not the group; a kind of malware is not its user

### IOC
Also: IOCINT
Works on: domain, url, ip, hash, email, crypto, onion, file:apk, file:exe, file:elf, file:dex
Tools: identifier finder, threat list reader and writer
Never mix up: named in a case is not harmful by itself; an old trace may belong to someone new today

### TTP
Also: TTPINT
Works on: text
Tools: fraud matrix
Never mix up: the same trick is not the same person

## Networks and addresses
Lead: Infrastructure Lead

### NETINT
Works on: file:pcap, file:pcapng
Tools: network recording reader
Never mix up: a steady connection is not always malware; an open port is not a weakness

### INFRAINT
Also: CERTINT
Works on: domain, url, email, file:html
Tools: name comparison, lookups
Never mix up: a shared server is not a shared owner

### DNS
Also: DNSINT
Works on: domain, url, email
Words: \bIN\s+(?:A|AAAA|MX|TXT|NS)\b
Tools: DNS reader, lookups
Never mix up: a shared name server is not a shared owner; the first time a name was seen is not the day it was made

### DOMAININT
Works on: domain, url, email
Tools: name comparison, lookups
Never mix up: the registrar is not the buyer; an old domain is not an honest one; a domain is not a company

### IP
Also: IPINT, ASNINT
Works on: ip
Tools: address sums, lookups
Never mix up: an IP address is not a person; the place of an IP is not a home address; a bad name from last year may be out of date

### BGPINT
Also: BGP, BGP_INT, ROUTINGINT
Works on: ip, asn
Words: \bbgp\b|as[ _-]?path|TABLE_DUMP|show ip bgp
Tools: route tables, RIPEstat
Never mix up: the network that announces an address is not the person who used it; two announcers are not always a takeover

## Weak points and malware
Lead: Malware and Weakness Lead

### TECHINT
Words: any ?desk|team ?viewer|quick ?support|rustdesk|airdroid|ultraviewer|ammyy|screen ?connect|supremo|alpemix|zoho assist|iperius|hoptodesk|mozilla/5|\b(?:android|ios|windows)\s
Tools: device reader
Never mix up: a tool is not guilty by itself; its use decides

### MALINT
Also: MALWAREINT, APPINT, MOBILEINT
Works on: file:apk, file:exe, file:elf, file:pdf, file:docx, file:xlsx, file:pptx, file:text, file:html
Tools: program and app reader
Never mix up: what a file can do is not what it did; an address inside a file was not always contacted

### VULNINT
Works on: cve
Words: cvss
Tools: score sums, lookups
Never mix up: a high score is not an attack; having the software is not being open to attack

### EXPLOIT
Also: EXPLOITINT
Works on: cve
Tools: lookups
Never mix up: known use somewhere is not use against you

## Leaks and dark web
Lead: Exposure Lead

### DARKINT
Also: DARKWEBINT
Works on: onion
Words: pgp|fullz|dump|combo ?list|escrow|vendor|bank logs|sim ?box|bulk sms|corporate account|mule|logs for sale|cc shop
Tools: check digits
Never mix up: an offer on a market is not proof that the goods exist

### BREACH
Also: BREACHINT
Works on: table
Words: breach|leaked|knew my|for sale
Tools: statement reader
Never mix up: an address in a leak does not mean that company was broken into; a sample is not the whole list; a new offer is not a new leak

### CREDINT
Also: EXPOSUREINT
Words: masked\]|removed\]
Tools: secret finder
Never mix up: exposed is not valid, and valid is not misused; a new password does not end open sessions
