import { expect } from "vitest";

expect.extend({
  toHaveAttribute(element: Element, name: string, value: string) {
    const actual = element.getAttribute(name);
    return {
      pass: actual === value,
      message: () => `expected attribute ${name} to be "${value}"`,
      actual,
      expected: value,
    };
  },
  toHaveValue(element: HTMLInputElement, value: string) {
    return {
      pass: element.value === value,
      message: () => `expected the field value to be "${value}"`,
      actual: element.value,
      expected: value,
    };
  },
});
