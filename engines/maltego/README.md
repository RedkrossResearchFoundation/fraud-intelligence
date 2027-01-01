# Using the AI employees from inside Maltego

There are two ways to work with Maltego. Neither needs a Maltego licence key in this project.

## 1. Move a board into Maltego, or a Maltego graph onto a board

On the board page choose "Take out as":

- **Tables for Maltego**: a zip with one CSV file for each pair of kinds (for example domain and IP address) and a note with the column
  mapping. In Maltego use "Import Graph from Table" once for each file.
- **GraphML**: Maltego, Gephi and yEd can open it.

The other way round, "Bring in a file" on the board reads a Maltego graph file (`.mtgx`), GraphML, an Nmap XML result, a ZAP report,
a SpiderFoot CSV, STIX 2.1, or any text.

## 2. Run the AI employees as transforms inside Maltego

`transform.py` in this folder is a Maltego local transform. Maltego starts it on your computer, it asks the desk of the AI employees
(which must be running: `start.bat` or `start.sh`), and the details that were found come back as Maltego entities. The findings
themselves appear in Maltego's output window.

Set it up once for each kind of entity you want to use it on:

1. In Maltego open **Transforms**, then **New Local Transform**.
2. Display name: for example `RedKross: follow a domain`. Input entity type: `Domain`.
3. Command: the Python of this project.
   Windows: `...\fraud-intelligence\engines\.venv\Scripts\python.exe`
   Mac and Linux: `.../fraud-intelligence/engines/.venv/bin/python`
4. Parameters: `transform.py --kind domain --run free`
5. Working directory: this folder (`.../fraud-intelligence/engines/maltego`).

Parameters for other entity types:

| Maltego entity   | Parameters                                      |
|------------------|-------------------------------------------------|
| Domain           | `transform.py --kind domain --run free`         |
| IPv4 Address     | `transform.py --kind ip --run free`             |
| URL              | `transform.py --kind url --run free`            |
| Email Address    | `transform.py --kind email --run PARTS,TEAM`    |
| Phone Number     | `transform.py --kind phone --run PARTS,TEAM`    |
| Hash             | `transform.py --kind hash --run free`           |
| AS               | `transform.py --kind asn --run free`            |

`--run` takes `free` (code, the whole team and every free tool), `all` (also every tool you attached, each question counts against
its limit of the day), or a list such as `PARTS,DNS,internetdb,shodan`. Add `--live` to let the employees ask public sources too.

For email addresses and phone numbers the table above uses `PARTS,TEAM` on purpose: these steps stay on this computer. Asking an
outside service about a person's phone number or mailbox should be a decision you take each time, on the board.

## What was and was not tried

The answer of `transform.py` follows the form that Maltego documents for local transforms
(`MaltegoMessage` / `MaltegoTransformResponseMessage` / `Entities` / `UIMessages`), and the tests of this project read that answer
back. **It was not tried inside Maltego itself**, and neither were the table and GraphML imports. If Maltego shows nothing, run the
command by hand in a terminal with a value at the end and read what it prints.
