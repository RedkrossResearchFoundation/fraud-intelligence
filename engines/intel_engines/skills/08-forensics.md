# Forensics and software
Manager: Digital Forensics Manager
Mission: Keep files unchanged, read traces of machines, and check the parts that software is made of.

## Incident
Lead: Incident Lead

### FORENSIC
Also: FORENSICINT
Works on: files
Tools: fingerprint
Never mix up: a fingerprint proves that a file is unchanged, not that it is true

### DFIR
Also: DFIRINT, INCIDENTINT
Works on: file:text, table
Tools: log reader
Never mix up: a failed attempt is not a break-in; a missing line is not always deleted

### HOST
Also: HOSTINT
Words: \.exe|certutil|powershell|established|crontab|currentversion|authorized_keys|launchagents|schtasks|mshta
Tools: process list reader
Never mix up: a Windows tool is not malware by itself

## Cloud and containers
Lead: Cloud Lead

### CLOUDINT
Works on: file:json
Words: amazonaws|storage\.googleapis|blob\.core|arn:aws
Tools: cloud log reader
Never mix up: a named store is not an open store

### CONTAINER
Also: CONTAINERINT
Works on: file:text
Tools: container file reader
Never mix up: a setting in a file is not always what runs

## Code and packages
Lead: Software Lead

### CODEINT
Works on: file:text, file:html, file:json
Tools: syntax tree
Never mix up: a risky call is not a weakness until someone can reach it

### REPOINT
Works on: repo
Words: commit [0-9a-f]{7}
Tools: git reader, lookups
Never mix up: a name in a history can be set by anyone

### DEVINT
Works on: file:json
Words: commit [0-9a-f]{7}|licen[cs]e|copyright
Tools: git reader
Never mix up: many changes are not much responsibility

### PACKAGE
Also: PACKAGEINT
Works on: file:text, file:json
Tools: name comparison, lookups
Never mix up: a listed package is not always used; a known problem is not always reachable

### SBOM
Also: SBOMINT
Works on: file:text, file:json
Tools: parts list reader and writer
Never mix up: a parts list is not what is really installed
