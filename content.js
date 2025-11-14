let isSelecting = false;
let isDrawing = false;
let isSelectingText = false;
let blurIntensity = 5;
let highlightOpacity = 0.5; // Default opacity for highlights
let highlightColor = '#FFFF00'; // Default yellow color
let isHighlightMode = false; // false = blur mode, true = highlight mode
let startX, startY;
let region;
let overlay;
let lastHighlightedElement = null;
let blurHistory = [];
let redoHistory = []; // Add redo history
let originalUserSelect = '';

// Patch blur toggling to track history
function trackBlurAction(element, action) {
  if (!element) return;
  blurHistory.push({ element, action });
  // Clear redo history when new action is performed
  redoHistory = [];
}

const style = document.createElement('style');
document.head.appendChild(style);

function createOverlay() {
    if (overlay) return;
    overlay = document.createElement('div');
    overlay.id = 'blur-mode-overlay';
    document.body.appendChild(overlay);
    document.body.style.cursor = 'crosshair';
}

function removeOverlay() {
    if (overlay) {
        overlay.remove();
        overlay = null;
    }
    document.body.style.cursor = 'default';
    // Remove any remaining highlights
    if (lastHighlightedElement) {
        lastHighlightedElement.classList.remove('element-highlight');
        lastHighlightedElement = null;
    }
    // Restore text selection if it was disabled
    if (isSelectingText && originalUserSelect !== '') {
        document.body.style.userSelect = originalUserSelect;
        originalUserSelect = '';
    }
    isSelecting = false;
    isDrawing = false;
    isSelectingText = false;
}

function exitSelectMode() {
    document.body.style.cursor = 'default';
    // Remove any remaining highlights
    if (lastHighlightedElement) {
        lastHighlightedElement.classList.remove('element-highlight');
        lastHighlightedElement = null;
    }
    isSelecting = false;
}

// Removed cleanupAllModes - using simpler approach

function highlightElement(element) {
    // Remove previous highlight
    if (lastHighlightedElement) {
        lastHighlightedElement.classList.remove('element-highlight');
    }
    
    // Add highlight to new element
    if (element && element !== overlay && !element.closest('#blur-toolbar-container')) {
        element.classList.add('element-highlight');
        lastHighlightedElement = element;
    }
}

function updateBlurStyle() {
  // Use more reasonable z-index values (999999 for toolbar, 9999 for regions/overlay)
  style.textContent = `
    .blurred:not(#blur-toolbar-container):not(#blur-toolbar):not(#blur-toolbar *) {
      filter: blur(${blurIntensity}px) !important;
    }
    .blur-region {
      position: absolute;
      background-color: rgba(0, 0, 0, 0.01);
      backdrop-filter: blur(${blurIntensity}px);
      z-index: 9999;
      pointer-events: auto;
      cursor: pointer;
    }
    .blur-text {
      color: transparent !important;
      text-shadow: 0 0 ${blurIntensity}px rgba(0,0,0,0.5) !important;
      background: rgba(0,0,0,0.1) !important;
      border-radius: 2px !important;
    }
    .highlighted:not(#blur-toolbar-container):not(#blur-toolbar):not(#blur-toolbar *) {
      background-color: ${highlightColor} !important;
      opacity: ${highlightOpacity} !important;
    }
    .highlight-region {
      position: absolute;
      background-color: ${highlightColor};
      opacity: ${highlightOpacity};
      z-index: 9999;
      pointer-events: auto;
      cursor: pointer;
    }
    .highlight-text {
      background-color: ${highlightColor} !important;
      opacity: ${highlightOpacity} !important;
      border-radius: 2px !important;
    }
    /* Ensure toolbar and its children are always on top and never affected */
    #blur-toolbar-container {
      position: fixed !important;
      z-index: 999999 !important;
      pointer-events: auto !important;
      filter: none !important;
    }
    #blur-toolbar-container *, #blur-toolbar, #blur-toolbar * {
      filter: none !important;
      pointer-events: auto !important;
      z-index: inherit !important;
    }
    #blur-mode-overlay {
      position: fixed;
      top: 0;
      left: 0;
      width: 100vw;
      height: 100vh;
      background-color: rgba(0, 0, 0, 0.3);
      z-index: 9998;
      pointer-events: auto;
    }
    .element-highlight {
      outline: 2px solid #007acc !important;
      outline-offset: 2px !important;
      background-color: rgba(0, 122, 204, 0.1) !important;
    }
    .blur-notification {
      position: fixed;
      top: 80px;
      right: 20px;
      background: rgba(0, 0, 0, 0.85);
      color: white;
      padding: 12px 20px;
      border-radius: 8px;
      z-index: 999998;
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
      font-size: 14px;
      box-shadow: 0 4px 12px rgba(0, 0, 0, 0.3);
      animation: slideIn 0.3s ease;
    }
    @keyframes slideIn {
      from {
        transform: translateX(400px);
        opacity: 0;
      }
      to {
        transform: translateX(0);
        opacity: 1;
      }
    }
  `;
}

// Show notification to user
function showNotification(message, duration = 3000) {
  const notification = document.createElement('div');
  notification.className = 'blur-notification';
  notification.textContent = message;
  document.body.appendChild(notification);

  setTimeout(() => {
    notification.style.animation = 'slideIn 0.3s ease reverse';
    setTimeout(() => notification.remove(), 300);
  }, duration);
}

// Save current session
function saveSession() {
  const session = {
    blurIntensity,
    highlightOpacity,
    highlightColor,
    isHighlightMode,
    elements: [],
    regions: []
  };

  // Save blurred/highlighted elements with CSS selectors
  document.querySelectorAll('.blurred, .highlighted').forEach(el => {
    const selector = getElementSelector(el);
    if (selector) {
      session.elements.push({
        selector,
        type: el.classList.contains('blurred') ? 'blurred' : 'highlighted'
      });
    }
  });

  // Save regions with positions
  document.querySelectorAll('.blur-region, .highlight-region').forEach(region => {
    session.regions.push({
      type: region.classList.contains('blur-region') ? 'blur' : 'highlight',
      left: region.style.left,
      top: region.style.top,
      width: region.style.width,
      height: region.style.height
    });
  });

  return session;
}

// Generate a CSS selector for an element
function getElementSelector(element) {
  if (element.id) return `#${element.id}`;

  let path = [];
  let current = element;

  while (current && current.nodeType === Node.ELEMENT_NODE) {
    let selector = current.nodeName.toLowerCase();
    if (current.className && typeof current.className === 'string') {
      const classes = current.className.split(' ')
        .filter(c => c && !c.startsWith('blur') && !c.startsWith('highlight') && c !== 'element-highlight')
        .join('.');
      if (classes) selector += '.' + classes;
    }

    path.unshift(selector);
    current = current.parentElement;

    if (path.length > 5) break; // Limit depth
  }

  return path.join(' > ');
}

// Load session
function loadSession(session) {
  if (!session) return;

  // Restore settings
  blurIntensity = session.blurIntensity || 5;
  highlightOpacity = session.highlightOpacity || 0.5;
  highlightColor = session.highlightColor || '#FFFF00';
  isHighlightMode = session.isHighlightMode || false;

  // Update UI
  const intensitySlider = document.getElementById('toolbar-blur-intensity');
  const colorPicker = document.getElementById('toolbar-color-picker');
  const modeToggle = document.getElementById('toolbar-mode-toggle');

  if (intensitySlider) {
    intensitySlider.value = isHighlightMode ? highlightOpacity * 20 : blurIntensity;
  }
  if (colorPicker) colorPicker.value = highlightColor;
  if (modeToggle) {
    modeToggle.textContent = isHighlightMode ? '🖍️' : '🌫️';
    modeToggle.title = isHighlightMode ? 'Switch to Blur Mode' : 'Switch to Highlight Mode';
  }

  // Update color picker visibility
  const colorPickerContainer = document.querySelector('.color-picker-container');
  if (colorPickerContainer) {
    colorPickerContainer.style.display = isHighlightMode ? 'flex' : 'none';
  }

  updateBlurStyle();

  // Restore elements
  session.elements?.forEach(({ selector, type }) => {
    try {
      const elements = document.querySelectorAll(selector);
      elements.forEach(el => {
        el.classList.add(type);
        trackBlurAction(el, type);
      });
    } catch (e) {
      console.warn('Could not restore element:', selector);
    }
  });

  // Restore regions
  session.regions?.forEach(({ type, left, top, width, height }) => {
    const region = document.createElement('div');
    region.className = type === 'blur' ? 'blur-region' : 'highlight-region';
    region.style.left = left;
    region.style.top = top;
    region.style.width = width;
    region.style.height = height;
    document.body.appendChild(region);
    trackBlurAction(region, type === 'blur' ? 'region' : 'highlight-region');
  });

  showNotification('Session loaded successfully!');
}

function setupToolbarEventListeners() {
  const selectBtn = document.getElementById('toolbar-select-element');
  const drawBtn = document.getElementById('toolbar-draw-region');
  const clearBtn = document.getElementById('toolbar-clear-all');
  const undoBtn = document.getElementById('toolbar-undo');
  const intensitySlider = document.getElementById('toolbar-blur-intensity');
  const screenshotBtn = document.getElementById('toolbar-screenshot');
  const closeBtn = document.getElementById('toolbar-close');
  const dragHandle = document.getElementById('toolbar-drag-handle');
  const toolbar = document.getElementById('blur-toolbar');
  const modeToggle = document.getElementById('toolbar-mode-toggle');
  const colorPicker = document.getElementById('toolbar-color-picker');

  // Mode toggle button
  if (modeToggle) {
    modeToggle.addEventListener('click', () => {
      isHighlightMode = !isHighlightMode;
      modeToggle.textContent = isHighlightMode ? '🖍️' : '🌫️';
      modeToggle.title = isHighlightMode ? 'Switch to Blur Mode' : 'Switch to Highlight Mode';
      // Update slider label
      if (intensitySlider) {
        intensitySlider.title = isHighlightMode ? 'Highlight Opacity' : 'Blur Intensity';
      }
      // Show/hide color picker based on mode
      const colorPickerContainer = document.querySelector('.color-picker-container');
      if (colorPickerContainer) {
        colorPickerContainer.style.display = isHighlightMode ? 'flex' : 'none';
      }
    });
  }

  // Color picker with input validation
  if (colorPicker) {
    colorPicker.addEventListener('input', (e) => {
      const value = e.target.value;
      // Validate hex color format
      if (/^#[0-9A-F]{6}$/i.test(value)) {
        highlightColor = value;
        updateBlurStyle();
        // Update existing highlight regions AND highlighted elements
        document.querySelectorAll('.highlight-region').forEach(r => {
          r.style.backgroundColor = highlightColor;
        });
      }
    });
  }


  if (selectBtn) {
    selectBtn.addEventListener('click', () => {
      isSelecting = true;
      isDrawing = false;
      isSelectingText = false;
      document.body.style.cursor = 'crosshair';
    });
  }

  // Select text button logic
  const selectTextBtn = document.getElementById('toolbar-select-text');
  if (selectTextBtn) {
    selectTextBtn.addEventListener('click', () => {
      isSelectingText = true;
      isSelecting = false;
      isDrawing = false;
      document.body.style.cursor = 'text';
      // Enable text selection
      originalUserSelect = getComputedStyle(document.body).userSelect;
      document.body.style.userSelect = 'text';
    });
  }

  // Undo button logic - fixed memory leak by checking if element is in DOM
  if (undoBtn) {
    undoBtn.addEventListener('click', () => {
      // Remove the most recent blur action
      while (blurHistory.length > 0) {
        const last = blurHistory.pop();
        if (!last || !last.element) continue;

        // Check if element still exists in DOM (fixes memory leak)
        if (!document.body.contains(last.element)) {
          continue; // Skip removed elements
        }

        if (last.action === 'blurred') {
          last.element.classList.remove('blurred');
          redoHistory.push(last); // Add to redo history
          break;
        } else if (last.action === 'highlighted') {
          last.element.classList.remove('highlighted');
          redoHistory.push(last);
          break;
        } else if (last.action === 'region') {
          if (last.element.parentNode) {
            last.element.remove();
            redoHistory.push(last);
            break;
          }
        } else if (last.action === 'highlight-region') {
          if (last.element.parentNode) {
            last.element.remove();
            redoHistory.push(last);
            break;
          }
        } else if (last.action === 'text-blur') {
          // For text blur, we need to unwrap the span and restore original text
          const span = last.element;
          if (span.parentNode) {
            // Move all child nodes before the span
            while (span.firstChild) {
              span.parentNode.insertBefore(span.firstChild, span);
            }
            // Remove the empty span
            span.remove();
            redoHistory.push(last);
          }
          break;
        } else if (last.action === 'text-highlight') {
          // For text highlight, we need to unwrap the span and restore original text
          const span = last.element;
          if (span.parentNode) {
            // Move all child nodes before the span
            while (span.firstChild) {
              span.parentNode.insertBefore(span.firstChild, span);
            }
            // Remove the empty span
            span.remove();
            redoHistory.push(last);
          }
          break;
        }
      }
    });
  }

  // Redo button logic
  const redoBtn = document.getElementById('toolbar-redo');
  if (redoBtn) {
    redoBtn.addEventListener('click', () => {
      if (redoHistory.length > 0) {
        const last = redoHistory.pop();
        if (!last || !last.element) return;

        // Check if element still exists in DOM
        if (!document.body.contains(last.element)) {
          return;
        }

        if (last.action === 'blurred') {
          last.element.classList.add('blurred');
          blurHistory.push(last);
        } else if (last.action === 'highlighted') {
          last.element.classList.add('highlighted');
          blurHistory.push(last);
        } else if (last.action === 'region' || last.action === 'highlight-region') {
          document.body.appendChild(last.element);
          blurHistory.push(last);
        } else if (last.action === 'text-blur' || last.action === 'text-highlight') {
          // Re-apply text blur/highlight (this is complex, skip for now)
          showNotification('Cannot redo text selections');
        }
      }
    });
  }

  if (drawBtn) {
    drawBtn.addEventListener('click', () => {
      isDrawing = true;
      isSelecting = false;
      isSelectingText = false;
      createOverlay();
    });
  }

  if (clearBtn) {
    clearBtn.addEventListener('click', () => {
      document.querySelectorAll('.blurred').forEach(el => el.classList.remove('blurred'));
      document.querySelectorAll('.highlighted').forEach(el => el.classList.remove('highlighted'));
      document.querySelectorAll('.blur-region').forEach(el => el.remove());
      document.querySelectorAll('.highlight-region').forEach(el => el.remove());
      document.querySelectorAll('.blur-text').forEach(el => el.classList.remove('blur-text'));
      document.querySelectorAll('.highlight-text').forEach(el => el.classList.remove('highlight-text'));
      blurHistory = [];
      removeOverlay();
    });
  }

  // Intensity slider with input validation and comprehensive updates
  if (intensitySlider) {
    intensitySlider.addEventListener('input', (e) => {
      const value = parseFloat(e.target.value);
      // Validate input range
      if (isNaN(value) || value < 0 || value > 20) return;

      if (isHighlightMode) {
        highlightOpacity = value / 20; // Convert 0-20 to 0-1
        updateBlurStyle();
        // Update ALL highlight regions
        document.querySelectorAll('.highlight-region').forEach(r => {
          r.style.opacity = highlightOpacity;
        });
      } else {
        blurIntensity = value;
        updateBlurStyle();
        // Update ALL blur regions
        document.querySelectorAll('.blur-region').forEach(r => {
          r.style.backdropFilter = `blur(${blurIntensity}px)`;
        });
      }
    });
  }

  // Screenshot with proper DOM update waiting (fixes race condition)
  if (screenshotBtn) {
    screenshotBtn.addEventListener('click', () => {
      const toolbar = document.getElementById('blur-toolbar-container');
      const overlay = document.getElementById('blur-mode-overlay');

      if (toolbar) toolbar.style.display = 'none';
      if (overlay) overlay.style.display = 'none';

      // Use requestAnimationFrame to ensure DOM is updated before screenshot
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          chrome.runtime.sendMessage({ action: 'toolbar-screenshot' }, (response) => {
            // Show toolbar and overlay again after screenshot
            if (toolbar) toolbar.style.display = 'block';
            if (overlay) overlay.style.display = 'block';
          });
        });
      });
    });
  }

  if (closeBtn) {
    closeBtn.addEventListener('click', () => {
      const toolbar = document.getElementById('blur-toolbar-container');
      if (toolbar) toolbar.remove();
      removeOverlay();
    });
  }

  // Make toolbar draggable with optimized performance using requestAnimationFrame
  if (dragHandle && toolbar) {
    const toolbarContainer = document.getElementById('blur-toolbar-container');
    let isDragging = false;
    let dragOffset = { x: 0, y: 0 };
    let animationFrameId = null;
    let currentMousePos = { x: 0, y: 0 };

    dragHandle.addEventListener('mousedown', (e) => {
      isDragging = true;
      const rect = toolbarContainer.getBoundingClientRect();
      dragOffset.x = e.clientX - rect.left;
      dragOffset.y = e.clientY - rect.top;
      e.preventDefault();
      e.stopPropagation();
    });

    document.addEventListener('mousemove', (e) => {
      if (isDragging && !isSelecting && !isDrawing) {
        currentMousePos.x = e.clientX;
        currentMousePos.y = e.clientY;

        // Use requestAnimationFrame for smooth dragging
        if (!animationFrameId) {
          animationFrameId = requestAnimationFrame(() => {
            const x = currentMousePos.x - dragOffset.x;
            const y = currentMousePos.y - dragOffset.y;

            // Keep toolbar within viewport bounds
            const maxX = window.innerWidth - toolbarContainer.offsetWidth;
            const maxY = window.innerHeight - toolbarContainer.offsetHeight;

            toolbarContainer.style.left = Math.max(0, Math.min(x, maxX)) + 'px';
            toolbarContainer.style.top = Math.max(0, Math.min(y, maxY)) + 'px';
            toolbarContainer.style.right = 'auto'; // Remove right positioning

            animationFrameId = null;
          });
        }
      }
    });

    document.addEventListener('mouseup', () => {
      isDragging = false;
      if (animationFrameId) {
        cancelAnimationFrame(animationFrameId);
        animationFrameId = null;
      }
    });
  }
  
  // Save button - export session to JSON file
  const saveBtn = document.getElementById('toolbar-save');
  if (saveBtn) {
    saveBtn.addEventListener('click', () => {
      const session = saveSession();
      const json = JSON.stringify(session, null, 2);
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `blur-session-${Date.now()}.json`;
      a.click();
      URL.revokeObjectURL(url);
      showNotification('💾 Session saved!');
    });
  }

  // Load button - import session from JSON file
  const loadBtn = document.getElementById('toolbar-load');
  if (loadBtn) {
    loadBtn.addEventListener('click', () => {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = 'application/json';
      input.onchange = (e) => {
        const file = e.target.files[0];
        if (!file) return;

        const reader = new FileReader();
        reader.onload = (event) => {
          try {
            const session = JSON.parse(event.target.result);
            // Clear current state first
            document.querySelectorAll('.blurred').forEach(el => el.classList.remove('blurred'));
            document.querySelectorAll('.highlighted').forEach(el => el.classList.remove('highlighted'));
            document.querySelectorAll('.blur-region').forEach(el => el.remove());
            document.querySelectorAll('.highlight-region').forEach(el => el.remove());
            blurHistory = [];
            redoHistory = [];
            // Load new session
            loadSession(session);
          } catch (error) {
            console.error('Failed to load session:', error);
            showNotification('❌ Failed to load session. Invalid file format.');
          }
        };
        reader.readAsText(file);
      };
      input.click();
    });
  }

  // Initialize color picker visibility (hide by default since we start in blur mode)
  const colorPickerContainer = document.querySelector('.color-picker-container');
  if (colorPickerContainer) {
    colorPickerContainer.style.display = 'none';
  }
}

// Simple global event handlers
document.addEventListener('mousemove', (event) => {
  if (!isSelecting) return;
  
  const element = document.elementFromPoint(event.clientX, event.clientY);
  if (element && !element.closest('#blur-toolbar-container')) {
    highlightElement(element);
  }
});

// Click handler with element validation
document.addEventListener('click', (event) => {
  if (isSelecting) {
    event.preventDefault();
    event.stopPropagation();
    const element = document.elementFromPoint(event.clientX, event.clientY);
    if (element && !element.closest('#blur-toolbar-container')) {
      // Validate element exists in DOM before operations
      if (!document.body.contains(element)) {
        exitSelectMode();
        return false;
      }

      if (element.classList.contains('blur-region') || element.classList.contains('highlight-region')) {
        trackBlurAction(element, element.classList.contains('blur-region') ? 'region' : 'highlight-region');
        // Check parent exists before removing
        if (element.parentNode) {
          element.remove();
        }
      } else {
        if (isHighlightMode) {
          element.classList.toggle('highlighted');
          if (element.classList.contains('highlighted')) {
            trackBlurAction(element, 'highlighted');
          }
        } else {
          element.classList.toggle('blurred');
          if (element.classList.contains('blurred')) {
            trackBlurAction(element, 'blurred');
          }
        }
      }
    }
    exitSelectMode();
    return false;
  }
}, true);

// Draw region handlers
document.addEventListener('mousedown', (event) => {
  if (isDrawing) {
    startX = event.pageX;
    startY = event.pageY;
    region = document.createElement('div');
    region.className = isHighlightMode ? 'highlight-region' : 'blur-region';
    region.style.left = `${startX}px`;
    region.style.top = `${startY}px`;
    document.body.appendChild(region);
  }
});

document.addEventListener('mousemove', (event) => {
  if (region && isDrawing) {
    const width = Math.abs(event.pageX - startX);
    const height = Math.abs(event.pageY - startY);
    const left = Math.min(event.pageX, startX);
    const top = Math.min(event.pageY, startY);
    region.style.width = `${width}px`;
    region.style.height = `${height}px`;
    region.style.left = `${left}px`;
    region.style.top = `${top}px`;
  }
});

document.addEventListener('mouseup', (event) => {
  if (isDrawing) {
    isDrawing = false;
    if (region) {
      // Only track if region has a size (not a click)
      const width = parseInt(region.style.width || '0');
      const height = parseInt(region.style.height || '0');
      if (width > 0 && height > 0) {
        const actionType = region.classList.contains('highlight-region') ? 'highlight-region' : 'region';
        trackBlurAction(region, actionType);
      } else {
        // Remove accidental zero-size region
        region.remove();
      }
    }
    removeOverlay();
    region = null;
  }
});

// Text selection handler with error handling and user notification
document.addEventListener('mouseup', (event) => {
  if (isSelectingText) {
    const selection = window.getSelection();
    if (selection.rangeCount > 0 && !selection.isCollapsed) {
      const range = selection.getRangeAt(0);

      // Create a span to wrap the selected text
      const span = document.createElement('span');
      span.className = isHighlightMode ? 'highlight-text' : 'blur-text';

      try {
        // Extract the selected content and wrap it
        const contents = range.extractContents();
        span.appendChild(contents);
        range.insertNode(span);

        // Track for undo
        const actionType = isHighlightMode ? 'text-highlight' : 'text-blur';
        trackBlurAction(span, actionType);

        // Clear the selection and exit text selection mode
        selection.removeAllRanges();
        isSelectingText = false;
        document.body.style.cursor = 'default';
        if (originalUserSelect !== '') {
          document.body.style.userSelect = originalUserSelect;
          originalUserSelect = '';
        }
      } catch (error) {
        console.warn('Could not blur selected text:', error);
        showNotification('❌ Failed to blur text. Try selecting simpler text.');
        // Reset state on error
        isSelectingText = false;
        document.body.style.cursor = 'default';
        if (originalUserSelect !== '') {
          document.body.style.userSelect = originalUserSelect;
          originalUserSelect = '';
        }
      }
    }
  }
});

// Keyboard shortcuts handler
document.addEventListener('keydown', (event) => {
    // Check if toolbar exists before using shortcuts
    const toolbar = document.getElementById('blur-toolbar-container');
    if (!toolbar) return;

    // Escape key to cancel modes
    if (event.key === 'Escape') {
        if (isSelecting) {
            exitSelectMode();
        } else if (isDrawing) {
            removeOverlay();
        } else if (isSelectingText) {
            removeOverlay();
        }
        return;
    }

    // Ctrl/Cmd + Z for undo
    if ((event.ctrlKey || event.metaKey) && event.key === 'z' && !event.shiftKey) {
        event.preventDefault();
        const undoBtn = document.getElementById('toolbar-undo');
        if (undoBtn) undoBtn.click();
        return;
    }

    // Ctrl/Cmd + Shift + Z for redo
    if ((event.ctrlKey || event.metaKey) && event.key === 'z' && event.shiftKey) {
        event.preventDefault();
        const redoBtn = document.getElementById('toolbar-redo');
        if (redoBtn) redoBtn.click();
        return;
    }

    // Ctrl/Cmd + E for element select
    if ((event.ctrlKey || event.metaKey) && event.key === 'e') {
        event.preventDefault();
        const selectBtn = document.getElementById('toolbar-select-element');
        if (selectBtn) selectBtn.click();
        return;
    }

    // Ctrl/Cmd + D for draw region
    if ((event.ctrlKey || event.metaKey) && event.key === 'd') {
        event.preventDefault();
        const drawBtn = document.getElementById('toolbar-draw-region');
        if (drawBtn) drawBtn.click();
        return;
    }

    // Ctrl/Cmd + S for save session
    if ((event.ctrlKey || event.metaKey) && event.key === 's') {
        event.preventDefault();
        const saveBtn = document.getElementById('toolbar-save');
        if (saveBtn) {
            saveBtn.click();
        } else {
            // Fallback if button doesn't exist yet
            const session = saveSession();
            const json = JSON.stringify(session, null, 2);
            const blob = new Blob([json], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `blur-session-${Date.now()}.json`;
            a.click();
            URL.revokeObjectURL(url);
            showNotification('💾 Session saved!');
        }
        return;
    }
});

updateBlurStyle();

// Listen for messages from the injected script
window.addEventListener('message', (event) => {
  if (event.source !== window) return;
  if (event.data.type === 'SETUP_TOOLBAR') {
    setupToolbarEventListeners();
  }
});

// Listen for messages from background script (e.g., screenshot errors)
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === 'SCREENSHOT_ERROR') {
    showNotification('❌ Screenshot failed: ' + message.error);
  }
});
