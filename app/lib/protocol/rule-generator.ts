// SPDX-License-Identifier: Apache-2.0
import type { SimpleRuleInput } from "./generated/api";

export interface RuleGenerator {
  generate(input: SimpleRuleInput): Promise<string>;
}
