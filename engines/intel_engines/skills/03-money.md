# Money and companies
Manager: Financial Intelligence Manager
Mission: Follow the money and the firms, with sums that add up and no accusation.

## Payments and scams
Lead: Payment Trail Lead

### FININT
Works on: payments, amount
Tools: statement reader, sums
Never mix up: an unusual payment is not a crime; the account holder is not always the one who uses the account; money passing through is not ownership

### SCAMINT
Works on: text
Tools: fraud matrix
Never mix up: fitting a pattern is not a proven fraud; a complaint is not a verdict

### PAYMENT
Also: PAYMENTINT
Works on: utr, ifsc, upi, account, payments
Tools: reference decoder, lookups
Never mix up: an invoice is not a payment; a payment that was started is not one that arrived

### CRYPTOINT
Works on: crypto, txid
Words: usdt|bitcoin|crypto|wallet
Tools: check digits, lookups
Never mix up: a wallet is not a person; an exchange address belongs to many customers

## Companies and trade
Lead: Corporate Lead

### TRADEINT
Works on: container, table
Words: \bhsn?\b
Tools: check digits, sums
Never mix up: the sender is not always the maker; an odd price is not smuggling; an invoice is not a shipment

### CORPINT
Also: COMPANYINT, OWNERSHIPINT
Works on: cin, gstin, lei
Words: ltd|limited|llp|enterprises|traders|solutions|capital|securities|finance|foundation|trust
Tools: check digits, lookups
Never mix up: a director is not an owner; a shared address is not a shared owner; a brand is not a company

### ORGINT
Works on: email
Words: director|manager|ceo|cfo|chairman|founder|partner|boss|proprietor|recruiter
Tools: role finder
Never mix up: a title is not power; an organisation chart is not how work is really done

### SUPPLY
Also: SUPPLYCHAININT
Works on: table
Tools: sums
Never mix up: a supplier with a problem does not mean its customers have it; one supplier is not always one point of failure

## Lists and tenders
Lead: Compliance Lead

### SANCTIONS
Also: SANCTIONSINT
Works on: table
Words: ltd|limited|llp|\bmr\b|\bmrs\b|\bshri\b|officer|inspector|traders|shipping
Tools: name comparison, lookups
Never mix up: the same name is not the same person or firm

### PROCUREMENT
Also: PROCUREMENTINT
Works on: table
Tools: sums
Never mix up: close bids are a reason to look, not proof of an agreement
