# Risk and industry
Manager: Risk and Industry Manager
Mission: Put dangers in order, protect names and plants, and link cases.

## Fraud cases
Lead: Fraud Case Lead

### FRAUDINT
Works on: text
Tools: fraud matrix
Never mix up: a complaint is not a proven fraud; being tricked is not being careless

### SCAMNET
Also: SCAM_NETWORK_INT
Works on: past, phone, upi, account, email, domain, url, crypto, handle, ip, package, utr
Tools: store of earlier cases
Never mix up: a shared number links cases, it does not name a gang

### BRAND
Also: BRANDINT
Works on: domain, url, email, handle, upi, package
Tools: name comparison
Never mix up: a fan page is not a fake; the firm decides what misuse is

### REPUTATION
Also: REPUTATIONINT
Works on: table
Words: review|rating|trustpilot|play store|justdial
Tools: text comparison
Never mix up: many stars are not many customers

### MARKETPLACEINT
Also: MARKETPLACE_INT, CLASSIFIEDSINT
Words: \bolx\b|quikr|marketplace|second[- ]hand|\bqr\b|listing
Tools: fraud matrix, listing numbers
Never mix up: a low price is not a fraud; the account that posted is not always the person who wrote

### JOBINT
Also: JOB_INT, JOBADINT, RECRUITINT
Words: \bjob\b|vacancy|hiring|recruit|work from home|part[- ]time|offer letter|naukri|joining
Tools: fraud matrix
Never mix up: a small firm is not a fake firm; a real firm's name on an advert does not make the advert real

### COMPLAINTINT
Also: COMPLAINT_INT, GRIEVANCEINT
Words: complain|acknowledg|\bFIR\b|grievance|ncrp
Tools: tables, complaint numbers
Never mix up: many complaints are not a verdict; one complaint twice is not two victims

## Risk and assets
Lead: Risk Lead

### RISK
Also: RISKINT
Works on: findings
Tools: weighing
Never mix up: serious is not certain

### ASSET
Also: ASSETINT
Works on: payments, upi, account, crypto, phone, email
Tools: statement reader, sums
Never mix up: getting money is not owning it

### FACILITY
Also: FACILITYINT
Works on: question, table
Words: office|shop|warehouse|school|dukaan|factory|godown|society
Tools: safety list
Never mix up: a checked box is not a working device

## Plants and devices
Lead: Plant Safety Lead

### ENERGYINT
Works on: table
Words: electricity|power|bijli|light|kwh|\bkw\b
Tools: sums
Never mix up: a high bill is not a theft

### ICS
Also: ICS_OT_INT, OTINT
Works on: file:pcap, file:pcapng
Words: \d+/(?:tcp|udp)\s+open
Tools: network recording reader
Never mix up: reachable is not attacked

### SCADA
Also: SCADAINT
Works on: file:pcap, file:pcapng, table
Tools: network recording reader
Never mix up: a write command is not sabotage; ask who sent it

### IOT
Also: IOTINT
Works on: file:pcap, file:pcapng
Words: \d+/(?:tcp|udp)\s+open|camera|cctv|router|wifi|baby ?monitor|\bdvr\b|smart
Tools: network recording reader
Never mix up: a factory password is a risk, not yet a break-in

## Vehicles, ships and aircraft systems
Lead: Transport Safety Lead

### AUTOMOTIVE
Also: AUTOMOTIVEINT
Works on: vin, table
Words: \bdtc\b|\bobd\b|fault code|trouble code
Tools: check digits
Never mix up: a fault code is a hint, not the broken part

### MARCYBER
Also: MARITIME_CYBER_INT
Words: \$G[PNLA]RMC|!(?:AI|BS)VD
Tools: ship message decoder, map sums
Never mix up: a jump can be a bad receiver, not an attack

### AVCYBER
Also: AVIATION_CYBER_INT
Words: \b8[D-F][0-9A-F]{26}\b
Tools: aircraft message decoder
Never mix up: a strange message is not a strange aircraft
