(() => {
  "use strict";

  // Styles that hide content until a script reveals it only apply under this class, so a JavaScript failure leaves the page readable
  document.documentElement.classList.add("js");
})();
