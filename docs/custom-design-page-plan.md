# Custom design page plan

Give a shopper with a half-formed idea the same clear starting point as someone who already has a stone, a budget and a sketch. The public Custom Design navigation already leads to `/design-studio/`. Keep that address, its search metadata and existing request handling.

| Part of the visit | Design decision | How to check it |
| --- | --- | --- |
| First impression | Open with a cushion-cut ring over a drawing of its setting. Use the wine-coloured part of the image for the headline and one primary action, “Start my design.” On a phone, place the ring above the text. | At phone and desktop sizes, the ring, headline and action are readable together. The action takes the shopper directly to the brief. |
| Understand the work | Tell one design story using the Fancy Shape bracelet. Let the shopper switch between the existing sketch, yellow-gold photograph and wrist photograph. Caption the visible detail in each image and link to the actual piece. | Each selection changes the image, alternative text, caption and selected state together. With JavaScript disabled, each view links to its original image. |
| Describe an idea | Ask about the piece first. Allow free text as well as common piece suggestions. Put the description and a single reference photo together. | Someone can describe an unusual piece, choose or drop a photo, inspect its thumbnail, replace it or remove it. |
| Add specifications | Group metal, stone, setting, measurements, occasion, date, budget and an inspiration link in one optional disclosure. Keep entered values when the disclosure closes. | A brief can be submitted with the disclosure closed. An invalid link reopens the details for correction. |
| Send the brief | Ask for contact information last. Require only the piece, name and email. Explain when the atelier typically replies and when it confirms pricing. | The existing form receives the same field names and attached file. A failed submission preserves the brief and a retry uses the same request reference. A successful submission focuses the receipt. |
| Answer remaining questions | Use short, expandable answers about early ideas, virtual appointments and how the atelier confirms cost and timing. | Answers can be opened by keyboard or touch. A visitor can reach the brief without opening any of them. |

## Implementation and review

1. Capture the existing page at the same desktop and mobile sizes that will be used to review the redesign.
2. Build the public composition with the storefront's existing typography, catalogue, image processor and navigation. Use the new ring artwork as an illustration. Source the bracelet views from its product record.
3. Reorganize the shared enquiry form while retaining its multipart submission, receipt and editor attachment support. Keep the technical fields expanded when the private editor supplies a design.
4. Review the opening crop, line breaks, gallery controls, form spacing and horizontal overflow on narrow and wide screens. Exercise the gallery, native form fallback, keyboard validation, photo selection and removal, and the failed-submit retry.
5. Run the storefront build and shopper journeys, then the separate studio preview checks. Verify that the public page loads only the request experience and that the hidden editor still transfers its design into the brief.
