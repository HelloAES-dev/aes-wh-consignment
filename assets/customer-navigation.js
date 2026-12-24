// Keep the four customer destinations consistent across their pages.
const customerNavigationIcons = {
  home: [
    'M3 10.5 12 3l9 7.5',
    'M5 9.5V21h14V9.5',
    'M9 21v-7h6v7'
  ],
  inventory: [
    'm3 7 9-4 9 4-9 4-9-4Z',
    'M3 7v10l9 4 9-4V7',
    'M12 11v10'
  ],
  withdrawal: [
    'M4 4h16v12H4z',
    'M12 10v11',
    'm9 18 3 3 3-3'
  ],
  return: [
    'm3 7 9-4 9 4-9 4-9-4Z',
    'M3 7v10l9 4 9-4V7',
    'm18 15-3 3 3 3',
    'M15 18h6'
  ]
};

// SVG paths are fixed application assets; labels remain real link text.
function createCustomerNavigationIcon(iconName) {
  const svgNamespace = 'http://www.w3.org/2000/svg';
  const icon = document.createElementNS(svgNamespace, 'svg');

  icon.setAttribute('viewBox', '0 0 24 24');
  icon.setAttribute('fill', 'none');
  icon.setAttribute('stroke', 'currentColor');
  icon.setAttribute('stroke-width', '1.8');
  icon.setAttribute('stroke-linecap', 'round');
  icon.setAttribute('stroke-linejoin', 'round');
  icon.setAttribute('aria-hidden', 'true');
  icon.classList.add('customer-navigation-icon');

  customerNavigationIcons[iconName].forEach((pathData) => {
    const path = document.createElementNS(svgNamespace, 'path');
    path.setAttribute('d', pathData);
    icon.append(path);
  });

  return icon;
}

document.querySelectorAll('.customer-navigation [data-nav-icon]')
  .forEach((link) => {
    const iconName = link.dataset.navIcon;

    if (Object.hasOwn(customerNavigationIcons, iconName)) {
      link.prepend(createCustomerNavigationIcon(iconName));
    }
  });
