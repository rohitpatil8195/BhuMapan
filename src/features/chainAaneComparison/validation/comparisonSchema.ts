export const numericInputPattern = /^\d*(\.\d*)?$/;
export const wholeNumberInputPattern = /^\d*$/;

export function isAllowedInput(value: string, wholeOnly: boolean): boolean {
  return (wholeOnly ? wholeNumberInputPattern : numericInputPattern).test(value);
}
