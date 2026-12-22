# Your eye records and RetinaX: a guide for patients

This guide explains what RetinaX keeps about you, who can see it, and how to stop someone from seeing it. You do not need to know anything about computers or blockchains to read it.

RetinaX is still being built. Your clinic decides how it uses RetinaX, so ask them if something here does not match what you see.

## The short version

- Your eye records are meant to stay with your clinic, in locked (encrypted) storage. RetinaX keeps a list of who is allowed to see them.
- That list is on a **public ledger**. Think of a notebook that many computers copy, that anyone can read, and that nobody can rub out.
- You can stop sharing with someone at any time. It works for the future. It cannot make them forget what they have already seen.
- Some entries in the notebook can never be deleted. Read [What cannot be deleted](#what-cannot-be-deleted) before you agree to use RetinaX.

## What is stored

| What | Where | Who can read it |
| ---- | ----- | --------------- |
| Your test results, images and prescriptions | With your clinic, not on the ledger | People you share with, and the clinic that made them |
| A "fingerprint" of each record: a code that shows whether the record was changed | On the ledger | Anyone, but the code does not show your results |
| Your account number | On the ledger | Anyone |
| The name your account was registered with | On the ledger | Anyone |
| Who you share with, when it started and when it ends | On the ledger | Anyone |
| When someone opened a record, and what type of record it is | On the ledger | Anyone |
| Your emergency contact: name, relationship, phone and email, **if you add one** | On the ledger | Anyone |

Your account number does not say who you are. But if someone learns that it is yours, they can look up everything on the ledger that belongs to it.

**Tips**

- Ask your clinic to register you with a code instead of your real name.
- Do not add an emergency contact in RetinaX for now. Give it to your clinic instead. Your contact also has a right to privacy.

## Who can see your records

- **You.**
- **The clinic or doctor who made the record.** You cannot remove their access to records they made. In many countries the law says they must keep them.
- **People you have shared with**, until the end date or until you stop sharing.
- **A parent or guardian**, if one is set up for you.
- **Emergency staff**, for a limited time, if they ask for emergency access. This is written down, and you can see it later.
- **RetinaX administrators** with special permission.

## How to stop sharing

You need two things: your account, and the account number of the person or clinic you want to remove. If you cannot do this yourself, ask your clinic to help you. Never give anyone your secret key or recovery words, not even your clinic.

There is more than one way to share, and **each one has its own "off" switch**. If you are not sure which one you used, turn off all of them. Turning off something that was never on does no harm.

| How you shared | What to ask for | Name of the action |
| -------------- | --------------- | ------------------ |
| You gave consent to a person or clinic | "Take back my consent" | `revoke_consent` |
| You gave access to all your records | "Remove their access" | `revoke_access` |
| You gave access to one record | "Remove their access to this record" (once for each record) | `revoke_record_access` |
| Someone got emergency access | "End this emergency access" | `revoke_emergency_access` |
| You have a guardian and no longer need one | "Remove my guardian" | `revoke_guardian_access` |

**Then check that it worked.** Ask your clinic, or the person helping you, to look up the access again. It should say `None`.

### What happens next

- RetinaX stops giving them your records straight away.
- They still have anything they already saved, printed or remember. You can ask them to delete it, and the law may give you the right to insist.
- The ledger still shows that you once shared with them.

## What cannot be deleted

We want to be honest about this. When something is written on the ledger, copies are kept by many computers around the world. **Nobody can delete all of them. Not you, not your clinic, not RetinaX.**

This includes your account number, the name you registered with, record fingerprints, who you shared with and when, and an emergency contact if you added one. Changing or removing one of these hides the old version from normal use, but the old version stays in the ledger's history.

What **can** be deleted:

- Your real records, because they are kept by your clinic and not on the ledger. Ask the clinic. They may have to keep them for some years by law.
- The key that unlocks your records, if your clinic uses one. Without it, a locked copy cannot be read.

If you do not want a permanent public trace, tell your clinic **before** they add you to RetinaX.

## Questions people ask

**Can anyone see my eye test results?**
Not on the ledger. It only holds a fingerprint of the record. But people can see that a record exists and when it was opened.

**What if I lose my secret key?**
Tell your clinic straight away. They can explain whether your account can be recovered.

**What if I think someone looked at my records without permission?**
Ask your clinic for the list of who opened your records. If you are not happy with the answer, you can complain to the data protection office in your country.

**Who do I ask for help?**
Start with your clinic. They know you, and they are responsible for your records.

## Words used here

- **Ledger:** a public list that many computers copy and nobody can rub out.
- **Encrypted:** locked, so that only someone with the right key can read it.
- **Fingerprint (hash):** a code made from a record. If the record changes, the code changes too.
- **Consent:** your permission. You can take it back.
- **Secret key:** the password-like code that controls your account. Keep it private.
