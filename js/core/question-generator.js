/**
 * Core question generation and template processing
 */
class QuestionGenerator {
  constructor() {
    this.questionBank = {};
  }

  async loadQuestionBank() {
    try {
      const response = await fetch('src/data/question_bank.json');
      this.questionBank = await response.json();
      return true;
    } catch (error) {
      console.error("Failed to load question bank:", error);
      this.questionBank = {};
      return false;
    }
  }

  /**
   * Unified text processing – now correctly uses __display for plain {var}
   */
  processTemplateText(text, variables) {
    if (!text) return "";

    let result = text;

    // Helper to get absolute value of display string (remove leading minus in LaTeX fractions and plain numbers)
    const getAbsDisplayValue = (dispVal) => {
      if (!dispVal || typeof dispVal !== 'string') return dispVal;
      // Handle \frac{-n}{d} -> \frac{n}{d}
      dispVal = dispVal.replace(/\\frac\{-(\d+)\}/, '\\frac{$1}');
      // Handle plain negative numbers: -3 -> 3
      if (dispVal.startsWith('-')) {
        dispVal = dispVal.substring(1);
      }
      return dispVal;
    };

    /* --------------------------------------------------------------
       Step 1a - {var|signedCoef}term (remove zero terms cleanly)
       -------------------------------------------------------------- */
    result = result.replace(
      /\{([a-zA-Z_][a-zA-Z0-9_]*)\|signedCoef\}\s*([a-zA-Z][a-zA-Z0-9_]*(?:\^\{?-?\d+\}?)?)/g,
      (match, varName, attachedTerm) => {
        const value = variables[varName];
        if (value === undefined || value === null) return match;

        const displayValue = variables.__display?.[varName];
        if (value === 0) return '';

        const sign = value >= 0 ? '+' : '-';

        // If we have a display value (e.g., fraction) and value is not ±1, use it
        if (displayValue && Math.abs(value) !== 1) {
          return `${sign}${getAbsDisplayValue(displayValue)}${attachedTerm}`;
        }

        const coef = Math.abs(value) === 1 ? '' : Math.abs(value).toString();
        return `${sign}${coef}${attachedTerm}`;
      }
    );

    /* A sign-only coefficient of 1 should contribute only its sign.
       For example, +1z becomes +z and -1z becomes -z. */
    result = result.replace(
      /\{([a-zA-Z_][a-zA-Z0-9_]*)\|sign\}\s*([a-zA-Z][a-zA-Z0-9_]*)/g,
      (match, varName, attachedTerm) => {
        const value = variables[varName];
        if (value === undefined || value === null) return match;
        if (Math.abs(value) === 1) {
          return `${value >= 0 ? '+' : '-'}${attachedTerm}`;
        }
        return match;
      }
    );

    /* --------------------------------------------------------------
       Step 1 – {var|option…}  (your original formatter)
       -------------------------------------------------------------- */
    /* --------------------------------------------------------------
       Step 1b - {var|coef}term (remove zero terms cleanly)
       -------------------------------------------------------------- */
    result = result.replace(
      /\{([a-zA-Z_][a-zA-Z0-9_]*)\|coef\}\s*([a-zA-Z][a-zA-Z0-9_]*(?:\^\{?-?\d+\}?)?)/g,
      (match, varName, attachedTerm) => {
        const value = variables[varName];
        if (value === undefined || value === null) return match;

        const displayValue = variables.__display?.[varName];
        if (value === 0) return '';

        const sign = value < 0 ? '-' : '';

        // If we have a display value (e.g., fraction) and value is not ±1, use it
        if (displayValue && Math.abs(value) !== 1) {
          return `${sign}${getAbsDisplayValue(displayValue)}${attachedTerm}`;
        }

        const coef = Math.abs(value) === 1 ? '' : Math.abs(value).toString();
        return `${sign}${coef}${attachedTerm}`;
      }
    );

    result = result.replace(/\{([a-zA-Z_][a-zA-Z0-9_]*)(\|[a-zA-Z0-9:_-]+)*\}/g, (match, varName, opts) => {
      const value = variables[varName];
      if (value === undefined || value === null) return match;

      const options = opts ? opts.slice(1).split('|') : [];

      // If no formatter options, let Step 2 handle it with display values
      if (options.length === 0) return match;

      // Get display value (e.g., fraction) if it exists
      const displayValue = variables.__display?.[varName];

      if (options.includes('signedCoef')) {
        if (value === 0) return '+0';
        const sign = value >= 0 ? '+' : '-';

        // If we have a display value (e.g., fraction) and value is not ±1, use it
        if (displayValue && Math.abs(value) !== 1) {
          const absDisplay = getAbsDisplayValue(displayValue);
          return `${sign}${absDisplay}`;
        }

        const coef = Math.abs(value) === 1 ? '' : Math.abs(value).toString();
        return `${sign}${coef}`;
      }

      const useSign = options.includes('sign');
      const useCoef = options.includes('coef');

      let sign = '';
      let coef = '';

      if (useSign) {
        sign = value >= 0 ? '+' : '-';
      } else if (value < 0) {
        sign = '-';
      }

      const absVal = Math.abs(value);

      if (useCoef) {
        // If we have a display value (e.g., fraction) and value is not ±1, use it
        if (displayValue && absVal !== 1) {
          coef = getAbsDisplayValue(displayValue);
        } else {
          coef = absVal === 1 ? '' : String(absVal);
        }
      } else {
        // Use display value if available, otherwise numeric value
        if (displayValue && absVal !== 1) {
          coef = getAbsDisplayValue(displayValue);
        } else {
          coef = String(absVal);
        }
      }

      return `${sign}${coef}`;
    });

    /* --------------------------------------------------------------
       Step 2 – plain {var}
       -------------------------------------------------------------- */
    result = window.QuestionUtils.replaceTemplateVariables(result, variables);

    // Clean up spacing artifacts left behind when a zero signed-coefficient term is removed.
    result = result
      .replace(/\s{2,}(?=[+\-])/g, ' ')
      .replace(/\s{2,}(?=\\\))/g, ' ')
      .replace(/([=(\{]\s*)\+/g, '$1');

    /* --------------------------------------------------------------
       Step 3 – wrap simple exponents x^2 → x^{2}
       -------------------------------------------------------------- */
    result = result.replace(/([a-zA-Z0-9\)\]])\^(-?\d+)/g, (_, base, exp) => {
      return `${base}^{${exp}}`;
    });

    return result;
  }

  /* -----------------------------------------------------------------
     The rest of the class is unchanged – only the method above matters
     ----------------------------------------------------------------- */
  getCourses() {
    return Object.keys(this.questionBank);
  }

  getChapters(course) {
    if (!this.questionBank[course]) return [];

    const hiddenChapters = new Set(this.questionBank[course].__hiddenChapters || []);
    return Object.keys(this.questionBank[course]).filter(chapter =>
      !chapter.startsWith("__") && !hiddenChapters.has(chapter)
    );
  }

  getQuestionsFromChapters(course, chapters) {
    if (!this.questionBank[course]) return [];
    return chapters.flatMap(chapter =>
      this.questionBank[course][chapter] || []
    );
  }

  filterQuestions(questions, filters) {
    return questions.filter(question => {
      if (filters.objective && question.objective !== filters.objective) return false;
      if (filters.difficulty && question.difficulty !== filters.difficulty) return false;
      return true;
    });
  }

  generateQuestion(template) {
    const question = JSON.parse(JSON.stringify(template));
    const variables = window.QuestionUtils.generateQuestionVariables(question);

    const questionText = this.processTemplateText(question.question || "", variables);
    const answerText   = this.processTemplateText(question.answer   || "", variables);
    const solutionText = this.buildSolution(question, answerText);

    return {
      ...question,
      questionText,
      answer: answerText,
      solution: solutionText,
      variables,
      variableErrors: variables.__errors || [],
      generatedAt: new Date().toISOString()
    };
  }

  buildSolution(question, answerText) {
    if (!answerText) {
      return `
        <div class="solution-steps">
          <strong>Basic solution steps:</strong>
          <ol>
            <li>Write the given information and identify the required quantity.</li>
            <li>Apply the stated relationship or operation.</li>
            <li><strong>Final answer:</strong> No answer is currently supplied for this item.</li>
          </ol>
        </div>
      `;
    }

    const detailedPattern = /(?:\bstep\s*\d\b|\bsteps?:|\bfollow the order|propert(?:y|ies) used|substitut(?:e|ing)|simplif(?:y|ied)|isolate|because\b)/i;
    if (detailedPattern.test(answerText)) return answerText;

    const objective = (question.objective || "").toLowerCase();
    let action = "Apply the stated operation and simplify.";

    if (/solve|equation|isolate/.test(objective)) {
      action = "Apply inverse operations to isolate the variable.";
    } else if (/simplify|distribut|combine|factor/.test(objective)) {
      action = "Apply the indicated algebraic rules, distribute or factor as needed, and combine like terms.";
    } else if (/evaluate|order of operations|substitut/.test(objective)) {
      action = "Substitute the given values and simplify using the order of operations.";
    } else if (/graph|intercept|slope|domain|range|transform/.test(objective)) {
      action = "Identify the key values or transformations and use them to construct or describe the graph.";
    } else if (/write|model|equation|expression|formula|inequality/.test(objective)) {
      action = "Identify the known quantities and translate the relationships into the requested mathematical form.";
    } else if (/convert|measurement|unit|percent|ratio|proportion/.test(objective)) {
      action = "Set up the conversion or relationship, apply the ratio or formula, and include units.";
    } else if (/area|perimeter|volume|surface|distance|angle|triangle|circle/.test(objective)) {
      action = "Choose the appropriate formula, substitute the given measurements, and simplify.";
    }

    return `
      <div class="solution-steps">
        <strong>Basic solution steps:</strong>
        <ol>
          <li>Write the given problem and identify the required quantity.</li>
          <li>${action}</li>
          <li><strong>Final answer:</strong> ${answerText}</li>
        </ol>
      </div>
    `;
  }

  getObjectives(questions) {
    const set = new Set();
    questions.forEach(q => q.objective && set.add(q.objective));
    return Array.from(set);
  }

  getDifficulties(questions) {
    const set = new Set();
    questions.forEach(q => q.difficulty && set.add(q.difficulty));
    return Array.from(set).sort();
  }
}

window.QuestionGenerator = new QuestionGenerator();
