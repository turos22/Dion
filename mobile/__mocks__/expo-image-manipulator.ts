export const SaveFormat = { JPEG: "jpeg", PNG: "png", WEBP: "webp" };
export const chamadas: { uri: string; resize: unknown; salvar: unknown }[] = [];
export const ImageManipulator = {
  manipulate(uri: string) {
    const registro: { uri: string; resize: unknown; salvar: unknown } = { uri, resize: null, salvar: null };
    chamadas.push(registro);
    const ctx = {
      resize(t: unknown) {
        registro.resize = t;
        return ctx;
      },
      async renderAsync() {
        return {
          async saveAsync(o: unknown) {
            registro.salvar = o;
            return { uri: `${uri}.reduzida.jpg`, width: 0, height: 0 };
          },
        };
      },
    };
    return ctx;
  },
};
