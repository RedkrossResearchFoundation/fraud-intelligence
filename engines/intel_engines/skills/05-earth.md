# Sky, sea and earth
Manager: Geospatial and Sensor Manager
Mission: Test claims about places, movement and measurements with physics and open codes.

## Ships and aircraft
Lead: Transport Tracking Lead

### MARINT
Works on: imo, mmsi
Tools: check digits, flag table
Never mix up: the flag is not the owner

### AVIINT
Also: AIRINT
Works on: aircraft
Words: flight|icao|transponder|mode ?s|\bhex\b
Tools: flag table
Never mix up: a booked flight is not a flown one

### AIS
Also: AISINT
Words: !(?:AI|BS)VD
Tools: ship message decoder
Never mix up: what a ship sends is typed in by its crew and can be false

### ADSB
Also: ADSBINT
Words: \b8[D-F][0-9A-F]{26}\b
Tools: aircraft message decoder
Never mix up: an aircraft message carries no proof of its sender

## Space, weather and air
Lead: Earth Observation Lead

### SPACEINT
Words: (?m)^1 [ \d]{5}[UCS]
Tools: orbit sums
Never mix up: a worked-out position is not a sighting

### SATINT
Works on: file:image
Words: \bS2[ABC]_MSI|\bL[COTE]0[4-9]_
Tools: picture reader, sun sums
Never mix up: the day of a satellite picture is not the day it was published

### ENVINT
Works on: table
Words: pm\s?2\.5|pm\s?10|\baqi\b
Tools: air scale
Never mix up: one reading is not a day's mean

### WEATHER
Also: WEATHERINT
Works on: file:image, coord
Words: rain|barish|storm|cyclone|flood|fog|kohra|snow|heat ?wave|sunny|clear sky
Tools: calendar, lookups
Never mix up: the weather of a city is not the weather of one street

## Measurements
Lead: Sensor Lead

### RF
Also: RFINT
Works on: freq
Words: jammer|signal booster|imsi|sim ?box|sms blaster|fake (?:tower|bts)
Tools: radio sums
Never mix up: a frequency is not a device

### METINT
Works on: table
Words: metar|\d{6}Z .*KT
Tools: trend sums
Never mix up: two things that move together do not cause each other

### MASINT
Works on: findings
Tools: joining of traces
Never mix up: a signature narrows down, it does not name

### RADINT
Words: \bprf\b|radar|speed gun
Tools: radio sums
Never mix up: a measured speed needs a checked device

### ACOUSTINT
Works on: file:wav
Tools: sound reader
Never mix up: a tone is not a place

### SEISINT
Words: quake|tremor|bhukamp|richter|magnitude|s\s?-\s?p\b
Tools: distance sums, lookups
Never mix up: feeling a shake is not the centre of the quake

### NUCINT
Works on: question
Words: (?:sv|rem|gy)\s*(?:/|per )\s*h|red mercury|rice puller|copper iridium|californium|nuclear|radiation
Tools: unit sums
Never mix up: a raised reading is not an accident; measure twice

## Maps and movement
Lead: Mobility Lead

### MAPINT
Works on: file:xml, file:json, coord, file:image, url
Tools: map sums
Never mix up: a line on a map is not a road that was driven

### LOCINT
Works on: question, pin, phone, story
Tools: city table
Never mix up: a claimed place is not a real one; a phone code is not where the phone is

### MOBINT
Works on: file:xml, table
Tools: map sums
Never mix up: the track of a phone is not the track of its owner

### TRANSPORT
Also: TRANSPORTINT
Works on: plate, parcel, eway
Words: \bawb\b|air ?way ?bill
Tools: check digits
Never mix up: the registered owner is not always the driver

### LOGINT
Works on: table
Words: parcel|courier|package|consignment
Tools: calendar
Never mix up: marked as delivered is not handed over
