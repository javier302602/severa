// RF-71 / RF-100: los plazos de remediación que mandó el analista no se
// pueden usar (no son días enteros positivos, o un nivel más grave tiene un
// plazo más largo que uno menos grave). El mensaje está escrito para el
// analista.
export class PlazosDeRemediacionInvalidosError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PlazosDeRemediacionInvalidosError';
  }
}
