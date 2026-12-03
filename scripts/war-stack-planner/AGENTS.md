# War Stack Planner presentation contract

- Preserve the existing purple theme, compact layout, and approved design. Standardize typography, spacing, padding, borders, backgrounds, corner radii, and component hierarchy using established conventions.
- Reuse existing CSS classes and rendering helpers for equivalent components. Keep strategy cards, recovery cards, warnings, adjustments, buttons, and status messages visually consistent.
- Place Undo and dismissal controls beside the element they affect. Prioritize immediate actions over supporting information, and avoid duplicated instructions and warnings.
- Use consistent date, time, and duration formatting. Clearly distinguish the readiness deadline, projected readiness, and maximum allowed delay.
- Associate fallback readiness, lateness, and flexibility breaches with their corresponding cooldown assumptions.
- Maintain equivalent presentation conventions across Web and PDA while respecting platform constraints and the root guidance on Web-first development and PDA ports.

- Establish a consistent visual hierarchy: section headings, component titles, field labels, primary values, and supporting descriptions. Use smaller, muted text for supporting descriptions, not primary information.
- Keep editable settings values at regular font weight and separate logical settings groups with consistent CSS spacing.
- Schedule timestamps must match event titles in font size and weight. Preserve right alignment and the existing timeline layout.
- Strategy and recovery cards must use consistent component styling and information order: benefit, projected readiness, required changes, reliability, and actions.
- Use consistent warning severity and presentation. Reserve prominent warnings for meaningful risks and actionable decisions; display historical and supporting information neutrally.
- Express fallback lateness relative to the applicable readiness deadline. Distinguish this from exceeding the maximum allowed delay. Keep both consequences visually associated with the relevant cooldown assumption.
- Review modified components against these conventions before completing a task. Report unrelated inconsistencies without fixing them outside the authorized scope.
