/**
 * jsdom has no modal dialogs. These stand-ins only open and close the element, which is what
 * decides whether its contents can be found. Import for the side effect in tests that open one.
 */
HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
  this.open = true;
};
HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
  this.open = false;
};
