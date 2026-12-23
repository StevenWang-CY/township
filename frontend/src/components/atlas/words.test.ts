import { describe, expect, it } from "vitest";
import { aboutWhat, askedPlainly, choiceWords, shortTownName, stillTrue, subject, together } from "./words";

const NJ = "Who should represent New Jersey's 11th Congressional District — Analilia Mejia (D), Joe Hathaway (R), or Alan B. Bond (I)?";
const MILL = "Millbrook has a one-time $12M surplus from the sale of the old mill property. What should it fund?";

describe("the question, set as a title page", () => {
  it("sets the choices apart from what is asked", () => {
    const { before, ask, choices } = askedPlainly(NJ);
    expect(before).toBe("");
    expect(ask).toBe("Who should represent New Jersey’s 11th Congressional District");
    expect(choices).toBe("— Analilia Mejia (D), Joe Hathaway (R), or Alan B. Bond (I)?");
    expect(`${ask} ${choices}`).toBe(NJ.replace("'", "’"));
  });

  it("sets what you need to know first apart from the question", () => {
    expect(askedPlainly(MILL)).toEqual({
      before: "Millbrook has a one-time $12M surplus from the sale of the old mill property.", ask: "What should it fund?", choices: "",
    });
  });

  it("leaves a plain question whole", () => {
    expect(askedPlainly("How should Harbor Point renew its waterfront?")).toEqual({ before: "", ask: "How should Harbor Point renew its waterfront?", choices: "" });
  });

  it("words each option as the question does, or by its own name and label", () => {
    const { choices } = askedPlainly(NJ);
    expect(choiceWords("Analilia Mejia", "Mejia", choices)).toBe("Analilia Mejia (D)");
    expect(choiceWords("Alan B. Bond", "Bond", choices)).toBe("Alan B. Bond (I)");
    expect(choiceWords("The Riverwalk Greenway", "Greenway", "")).toBe("The Riverwalk Greenway");
    expect(choiceWords("Fix It First", "Roads & Bridge", "")).toBe("Fix It First (Roads & Bridge)");
  });
});

describe("what people are talking about", () => {
  it("is said whole when it fits, without the notes in brackets", () => {
    expect(subject("whether the mill's memory gets honored or bulldozed")).toBe("whether the mill’s memory gets honored or bulldozed");
    expect(subject("healthcare access (uninsured)")).toBe("healthcare access");
    expect(subject("Engine 2 locked out of the posted bridge \u2014 eleven extra minutes to the Village")).toBe("Engine 2 locked out of the posted bridge");
    expect(subject("his rent, if Mr. Corbin's taxes go up")).toBe("his rent, if Mr. Corbin’s taxes go up");
  });

  it("gives up a last clause, never half of one", () => {
    expect(subject("whether Tessa can afford to take over a business in a decaying town")).toBe("whether Tessa can afford to take over a business");
    expect(subject("$540,000 a year leaving town as interest and catch-up payments")).toBe("$540,000 a year leaving town as interest");
    expect(subject("the unfunded pension liability and the comptroller's assumptions")).toBe("the unfunded pension liability");
  });
});

describe("a premise, later on", () => {
  it("stops counting the days, and keeps the rest word for word", () => {
    expect(stillTrue("Carlos lies awake over the bill, and Sofia can’t vote. Dover has three weeks to decide.")).toBe("Carlos lies awake over the bill, and Sofia can’t vote.");
    expect(stillTrue("Walt, Dana and Cass live in Harlow Crossing. Nine days to decide. Not all of them have made up their minds.")).toBe("Walt, Dana and Cass live in Harlow Crossing.");
    const montclair = "Jordan has a broken tooth and no insurance. Peggy asks whether the rabbi is fooling himself.";
    expect(stillTrue(montclair)).toBe(montclair);
  });
});

describe("names", () => {
  it("lists people the way they stand", () => {
    expect(together(["Tom"])).toBe("Tom");
    expect(together(["Carlos", "Tom"])).toBe("Carlos and Tom");
    expect(together(["Carlos", "Tom", "Maria"])).toBe("Carlos, Tom and Maria");
    expect(together(["Carmen and Alejandro", "Rosa"])).toBe("Rosa with Carmen and Alejandro");
    expect(together(["Raj and Sunita", "Aisha and Omar"])).toBe("Raj and Sunita with Aisha and Omar");
  });

  it("shortens only the names that need it", () => {
    expect(shortTownName("Parsippany-Troy Hills")).toBe("Parsippany");
    expect(shortTownName("Harlow Crossing")).toBe("Harlow Crossing");
    expect(shortTownName("Dover")).toBe("Dover");
  });
});

describe("what a talk was about, in a sentence", () => {
  const matter = (issue_label: string, label: string) => ({ issue: "x", issue_label, label, argument_id: "a" });
  it("goes by the issue where a talk is named after an argument", () => {
    expect(aboutWhat({ topic: "Against abolishing ICE", matter: matter("Immigration and ICE", "Against abolishing ICE") })).toBe("immigration and ICE");
    expect(aboutWhat({ topic: "Three empty storefronts", matter: matter("Main Street and economic development", "Three empty storefronts") })).toBe("Main Street and economic development");
  });
  it("says nothing of a talk that was only a talk", () => {
    expect(aboutWhat({ topic: "This and that", matter: null, why: { kind: "habit", text: "Ana and Ben met." } })).toBe("");
  });
  it("keeps the subject an older record gives it", () => {
    expect(aboutWhat({ topic: "healthcare access (uninsured)" })).toBe("healthcare access");
  });
});
