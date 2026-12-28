import { TERMS } from "@/lib/booking";
import type { Sections } from "@/lib/studio/defaults";

// The three policies linked from the footer, as Markdown (components/Markdown). The amounts come from TERMS, the same
// words the booking form shows, and the company's details from Business Info, so none of them can drift apart.
// They are at the addresses the old website had: links and search results from then still lead somewhere.

type Business = Sections["business"];
export type Policy = { title: string; description: string; body: (b: Business) => string };

/** Change it whenever the text of a policy changes */
export const POLICIES_UPDATED = "2026-12-28";

const reach = (b: Business) => `- Email: [${b.email}](mailto:${b.email})
- Phone and WhatsApp: [${b.mobile}](tel:${b.mobile.replace(/[^\d+]/g, "")})
- Address: ${b.address}`;

export const POLICIES = {
  "privacy-policy": {
    title: "Privacy Policy",
    description: "What Sea Seakers collects when you visit our website or book a yacht in Dubai, why we need it, who handles it and how to have it deleted.",
    body: (b) => `This policy explains what ${b.legal} ("${b.name}", "we") collects when you use this website or book a trip with us, and what we do with it.

## What we collect

**When you book:** your name and phone number, the yacht, day, time, length of the trip and number of guests, and anything you write in the message.

**When you sign in with Google:** your name, your email address and the account number Google uses for you. We never see your Google password, and we cannot read your email, contacts or files.

**When you use the website:** your internet (IP) address is kept with a booking and used to stop misuse, such as many false bookings. Our hosting provider also keeps ordinary technical records of visits.

We do not ask for card details on this website.

## Why we need it

- To arrange your trip, confirm it and contact you about it
- To show you your own bookings under My Orders
- To protect the website and our bookings from misuse
- To keep the business records we need

We do not sell your information, and we do not use it for advertising by other companies.

## Cookies

We use only the cookies the website needs. One keeps you signed in for up to 30 days, and one is used for a few minutes while you sign in with Google. If you use our chat, your browser remembers the conversation until you close the tab. We use no advertising or visitor-tracking cookies.

## Who handles it for us

- Vercel hosts the website
- Neon stores our bookings
- Cloudinary delivers our pictures
- Google handles sign-in
- WhatsApp carries your messages, when you choose to write to us there
- The notification service of our team's phones or browsers carries a short alert about your booking

These companies may handle information outside the UAE, including in the United States. Each has its own privacy policy. We may also share information when the law requires it.

## How long we keep it

We keep bookings for as long as we need them to arrange your trip, to answer questions about it and to meet our legal and accounting duties.

## Your choices

You can sign out at any time, and you can delete a booking under [My Orders](/orders) unless our captain has confirmed it. You can also ask us what we hold about you, or to correct or delete it. We may have to keep some records where the law requires it.

## Contact us

${reach(b)}

If we change this policy, we will publish the new version on this page.`,
  },
  "terms-and-conditions": {
    title: "Terms and Conditions",
    description: "The terms for booking a yacht or boat trip in Dubai with Sea Seakers: bookings, guests, safety on board, extras, weather and your responsibilities.",
    body: (b) => `These terms apply when you book a trip with ${b.legal} ("${b.name}", "we"). By booking, you agree to them for yourself and for your guests.

## Bookings

- A booking sent through this website is a request. It is confirmed only when our team confirms it with you.
- Please give a correct name and phone number, so that we can reach you.
- Prices are in UAE dirhams (AED). We agree the total with you before the booking is confirmed.
- Payment, changes and cancellation are covered by our [Payment & Cancellation Policy](/refund-cancellation-policy).

## Guests

- Every yacht has a maximum number of guests. We cannot take more than that number, for safety reasons.
- Children are generally welcome, but age restrictions may apply. They must be looked after by an adult at all times.
- Please ask us before you bring a pet.
- Tell us before the trip if a guest has a medical condition or needs help on board.

## Your trip

- Please arrive on time. A trip that starts late because of the guests may still have to end at the booked time.
- The route depends on the weather, the sea, traffic and the instructions of the authorities, and may change.
- The yacht, the crew and what is listed on its page are included. Extras, such as catering, a photographer or water sports, cost more and are agreed beforehand.
- Please ask us before you bring your own food and drinks.

## Safety on board

- The captain is responsible for safety. Everyone on board must follow the instructions of the captain and crew.
- The captain may refuse or end a trip when it is not safe, or when a guest's behaviour puts others at risk.
- Illegal drugs, weapons and anything else forbidden by UAE law may not be brought on board.
- Swimming and water sports are only allowed when the captain agrees, and with the safety equipment you are given.

## Damage and belongings

- The person who made the booking is responsible for damage to the yacht or its equipment caused by their guests, apart from normal wear.
- Please look after your belongings. We are not responsible for items that are lost or damaged, unless we caused it.

Nothing in these terms limits a responsibility that the law does not allow us to limit.

## Weather

If the captain or the authorities decide that it is not safe to sail, the trip does not go ahead at that time. See our [Payment & Cancellation Policy](/refund-cancellation-policy).

## Law

These terms are governed by the laws of the United Arab Emirates as applied in the Emirate of Dubai. Please contact us first if something is wrong, so that we can try to put it right.

## Contact us

${reach(b)}`,
  },
  "refund-cancellation-policy": {
    title: "Payment & Cancellation Policy",
    description: "How paying for, changing and cancelling a yacht booking with Sea Seakers in Dubai works, and what happens when the weather does not allow a trip.",
    body: (b) => `This policy applies to every trip booked with ${b.legal} ("${b.name}", "we"). It is part of our [Terms and Conditions](/terms-and-conditions).

## The short version

- ${TERMS.advance}
- ${TERMS.change}
- ${TERMS.refund}

## Paying

Our team agrees the total with you and tells you how to pay the advance. Your booking is confirmed once we have received it. We also agree with you when the rest is to be paid. No payment is taken on this website.

## Changing your booking

You can ask for another day, time, length or number of guests under [My Orders](/orders), or on WhatsApp. Your trip stays as it is until our team approves the change, and the yacht must be free at the new time.

${TERMS.change}

## Cancelling

You can cancel under [My Orders](/orders), or by writing to us on WhatsApp. ${TERMS.refund}

## Bad weather and safety

If the captain or the authorities decide that it is not safe to sail, we will contact you as soon as we can to agree another day or another solution.

## If we have to cancel

If we cannot provide the trip for a reason on our side, we will contact you as soon as we can to agree another day, another yacht or the return of what you have paid.

## Contact us

${reach(b)}`,
  },
} satisfies Record<string, Policy>;

export type PolicyPath = keyof typeof POLICIES;
export const POLICY_PATHS = Object.keys(POLICIES) as PolicyPath[];
