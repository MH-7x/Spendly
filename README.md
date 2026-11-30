# Spendly: a web app made for your phone

> **Disclaimer:** Spendly is a web app, but it is designed to be used on a **mobile phone**. It opens on a desktop too, where it shows as a narrow, phone-sized column.

Spendly is a simple expense tracker in Pakistani rupees (PKR). Add what you spend and what you receive, and it keeps your balance up to date.

It is built with plain **HTML, CSS and JavaScript**. There is no framework, build step or package to install.

## Screenshots

These are screenshots of the app itself, filled with sample data.

| Welcome | Setup | Home |
|:---:|:---:|:---:|
| <img src="screenshots/welcome.png" width="240" alt="Welcome screen"> | <img src="screenshots/setup.png" width="240" alt="Starting balance step"> | <img src="screenshots/home.png" width="240" alt="Home screen with balance"> |

| New entry | History | Reports |
|:---:|:---:|:---:|
| <img src="screenshots/add-entry.png" width="240" alt="Form for a new entry"> | <img src="screenshots/history.png" width="240" alt="Transaction history"> | <img src="screenshots/reports.png" width="240" alt="Monthly report with chart"> |

| Plan |
|:---:|
| <img src="screenshots/plan.png" width="240" alt="Budgets and subscriptions"> |

## Who is it for?

- **Students** tracking daily college costs such as fare and lunch
- **Freelancers** recording client payments next to costs like domains and hosting
- **Anyone** who wants to know where their money goes without a complicated app

## Features

- Running balance, with money in and money out for the current month
- Expenses and payments with a category, note and date
- Quick add for repeating a recent expense
- History with search and filters by month, type and category
- Monthly reports with a category chart and a six-month view
- Total and per-category budgets, with a warning at 80%
- Monthly and yearly subscriptions with due dates
- Edit entries, and undo a delete
- Light and dark mode, following your device setting

## How to use it

1. **Set up.** On first launch, enter your name and current balance. A monthly budget is optional.
2. **Add an expense.** Tap **+** or **Expense**, enter the amount, pick a category and tap **Save**.
3. **Add a payment.** Tap **Payment**. Enter the amount in PKR; you can write a foreign amount (such as AED) in the note.
4. **Fix a mistake.** Tap any entry to edit or delete it.
5. **Check your spending.** Open **History** to search, or **Reports** for monthly totals.
6. **Plan ahead.** In **Plan**, set budget limits and add subscriptions. Tap **Mark paid** when you pay one; only then is the money deducted.
7. **Change settings.** Use the icon at the top to edit your name or starting balance, or to add categories.

## Run it

Clone the repository and start a local server:

```bash
git clone https://github.com/MH-7x/Spendly.git
cd Spendly
python3 -m http.server 8000
```

Then open `http://localhost:8000`.

To use it on your phone, put these files on any static host (for example GitHub Pages) and open the address in your phone's browser.

## Your data

- When you run this code yourself, your data is saved **only in that browser**. It does not sync between devices.
- Clearing the browser's site data erases your records. There is no backup or export yet.
- The app has optional sync that works only when it is published as a Claude artifact with its database enabled.
- The font (Inter) loads from Google Fonts.

## Project structure

```
index.html     Page layout
style.css      Design and themes
app.js         App logic and storage
screenshots/   Images used in this README
```
