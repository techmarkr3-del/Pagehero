/** Customer details a template value can fill in. Meta shares a customer's name with a Page, but not their city, age or school. */
export const PERSON_TAGS = ['first_name', 'last_name', 'name'] as const;
/** What Meta's reviewers see in place of a real customer's name. */
export const PERSON_SAMPLES: Record<(typeof PERSON_TAGS)[number], string> = { first_name: 'Alex', last_name: 'Khan', name: 'Alex Khan' };

/** Replaces {first_name}, {last_name} and {name} with this customer's own. Someone with one name gets it for all three. */
export function fillPersonTags(value: string, fullName: string | null | undefined): string {
  const name = fullName?.trim().replace(/\s+/g, ' ') || 'there';
  const [first, ...rest] = name.split(' ');
  const by: Record<string, string> = { first_name: first, last_name: rest.join(' ') || first, name };
  return value.replace(/\{(first_name|last_name|name)\}/g, (_, tag) => by[tag]);
}
