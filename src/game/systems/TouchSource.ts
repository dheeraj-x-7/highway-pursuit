/** Digital touch state written by the on-screen controls. Throttle is automatic. */
export class TouchSource {
  left = false;
  right = false;
  brake = false;
  nitro = false;

  setSteerLeft(active: boolean): void {
    this.left = active;
  }

  setSteerRight(active: boolean): void {
    this.right = active;
  }

  setBrake(active: boolean): void {
    this.brake = active;
  }

  setNitro(active: boolean): void {
    this.nitro = active;
  }

  clearAll(): void {
    this.left = false;
    this.right = false;
    this.brake = false;
    this.nitro = false;
  }
}
