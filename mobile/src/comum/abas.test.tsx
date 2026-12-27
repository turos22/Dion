import { render } from "@testing-library/react-native";
import { CLARO, ESCURO } from "../tema";
import { opcoesAbas } from "./abas";

describe("opcoesAbas", () => {
  it.each([CLARO, ESCURO])("pinta cena e placeholder com o fundo do tema e pré-carrega vizinhas", async (t) => {
    const o = opcoesAbas(t, false);
    expect(o.sceneStyle).toEqual({ backgroundColor: t.fundo2 });
    expect(o.lazy).toBe(true);
    expect(o.lazyPreloadDistance).toBe(1);
    expect(o.animationEnabled).toBe(true);
    const { getByTestId } = await render(<>{o.lazyPlaceholder()}</>);
    expect(getByTestId("cena-carregando").props.style).toEqual(expect.objectContaining({ backgroundColor: t.fundo2 }));
  });

  it("sem animação com movimento reduzido", () => {
    expect(opcoesAbas(CLARO, true).animationEnabled).toBe(false);
  });
});
