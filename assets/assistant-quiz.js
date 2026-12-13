/* Local choices are rendered only by the active, verified setup flow. */
(function (root) {
  'use strict';
  function focusComposer() {
    const input = document.getElementById('ob-guidance-ai-input');
    if (input && !input.disabled) input.focus();
  }
  // A keyboard choice can replace its own control while the next question loads.
  function retainFocus(button, scope) {
    let timer;
    function stop() {
      observer.disconnect();
      clearTimeout(timer);
      document.removeEventListener('focusin', stop);
      document.removeEventListener('pointerdown', stop);
    }
    function restore() {
      if (!scope.isConnected || scope.hidden) {stop();return;}
      if (button.isConnected) return;
      if (document.activeElement !== document.body) {stop();return;}
      const candidates = scope.querySelectorAll('.ob-assistant-quiz-choice,button.is-primary,input,textarea,.ob-assistant-quiz-custom');
      const next = Array.from(candidates).find(control => !control.disabled && control.getClientRects().length);
      if (next) {stop();next.focus();}
    }
    const observer = new MutationObserver(restore);
    observer.observe(scope, {childList:true, subtree:true, attributes:true, attributeFilter:['disabled','hidden']});
    document.addEventListener('focusin', stop);
    document.addEventListener('pointerdown', stop);
    timer = setTimeout(stop, 15000);
  }
  function render(parent, question) {
    if (!parent || !question?.label || !Array.isArray(question.options)) return null;
    const group = document.createElement('fieldset');
    group.className = 'ob-assistant-quiz';
    const title = document.createElement('legend');
    title.textContent = question.label;
    group.append(title);
    const choices = document.createElement('div');
    choices.className = 'ob-assistant-quiz-options';
    group.append(choices);
    function add(label, action, custom) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = custom ? 'ob-assistant-quiz-custom' : 'ob-assistant-quiz-choice';
      button.textContent = label;
      button.addEventListener('click', event => {
        if (!group.isConnected || button.disabled) return;
        if (!custom && event.detail === 0 && document.activeElement === button) {
          const scope = parent.closest('#ob-assistant-practice-card,#ob-assistant-editor-card,#ob-assistant-actions-card,#ob-tracking-assist-card') || parent;
          retainFocus(button,scope);
        }
        action();
      });
      (custom ? group : choices).append(button);
    }
    if (typeof question.onSelect === 'function') {
      for (const option of question.options) {
        if (option && typeof option.label === 'string' && option.label.trim()) {
          add(option.label, () => question.onSelect(option.value), false);
        }
      }
    }
    if (typeof question.onCustom === 'function') {
      add(question.customLabel || 'Type my own answer', question.onCustom, true);
    }
    parent.append(group);
    return group;
  }
  root.OBAssistantQuiz = Object.freeze({render, focusComposer});
})(window);
