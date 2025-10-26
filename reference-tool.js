// Reference Extraction and Validation Tool
// Main application logic

class ReferenceValidator {
    constructor() {
        this.references = [];
        this.validationResults = [];
        this.initializeEventListeners();
    }

    initializeEventListeners() {
        // File input handler
        document.getElementById('fileInput').addEventListener('change', (e) => this.handleFileUpload(e));

        // Extract button
        document.getElementById('extractBtn').addEventListener('click', () => this.extractReferences());

        // Validate button
        document.getElementById('validateBtn').addEventListener('click', () => this.validateReferences());

        // Clear button
        document.getElementById('clearBtn').addEventListener('click', () => this.clearAll());
    }

    handleFileUpload(event) {
        const file = event.target.files[0];
        if (file) {
            document.getElementById('fileName').textContent = file.name;
            const reader = new FileReader();
            reader.onload = (e) => {
                document.getElementById('textInput').value = e.target.result;
            };
            reader.readAsText(file);
        }
    }

    cleanLineBreakHyphens(text) {
        // Fix broken words and text caused by line breaks
        // BUT preserve line breaks between references

        // FIRST: Ensure there's always a line break before reference starts
        // For IEEE format: before [number]
        text = text.replace(/([^\n])(\[\d+\])/g, '$1\n$2');

        // DISABLED: APA author detection pattern removed - it was causing FALSE SPLITS
        // Problem: Pattern matched periods within author lists (e.g., "A., Jaeger, J.")
        // This split single references into multiple fragments
        // Example: "Roli, A., Jaeger, J., & Kauffman..." became TWO references
        // Solution: Rely on natural line breaks between APA references instead
        // Original pattern: text.replace(/([.!?])\s*([A-Z][a-z]+,\s+[A-Z]\.)/g, '$1\n$2');

        // Pattern 1: hyphen + newline + word continuation (line-break hyphenation)
        // "digitiza-\ntion" → "digitization"
        text = text.replace(/([a-z])-\s*\n\s*([a-z])/gi, '$1$2');

        // Pattern 2: hyphen + space + word continuation (same line)
        // "word- word" → "wordword"
        text = text.replace(/([a-z])-\s+([a-z])/g, '$1$2');

        // Pattern 3: Fix broken URLs across line breaks
        // "https://example.com/\npath/to_file" → "https://example.com/path/to_file"
        text = text.replace(/(https?:\/\/[^\s]+)\s*\n\s*([^\s\[A-Z]+)/g, '$1$2');

        // Pattern 4: Fix URLs with underscores broken across lines
        // "path_\nto_file" → "path_to_file"
        //text = text.replace(/([a-zA-Z0-9_/])\s*\n\s*([a-zA-Z0-9_/])/g, '$1$2');

        // Pattern 5: Remove line breaks within references but preserve between references
        // Keep line breaks before:
        // - IEEE reference numbers: [13]
        // - APA author names: "Smith, J."
        // - URLs starting new lines: https://
        text = text.replace(/([^\n])\n(?![\[\(A-Z]|https?:)([^\n])/g, '$1 $2');

        // Pattern 6: Clean up multiple spaces created by line break removal
        text = text.replace(/  +/g, ' ');

        // Pattern 7: Clean up multiple newlines (but keep at least one)
        text = text.replace(/\n\n+/g, '\n');

        return text;
    }

    extractReferences() {
        let text = document.getElementById('textInput').value.trim();

        if (!text) {
            alert('Please upload a file or paste text first!');
            return;
        }

        // Clear previous results
        this.references = [];
        this.validationResults = [];

        // Clean up line-break hyphens before processing
        text = this.cleanLineBreakHyphens(text);

        // Split text into lines and extract references
        const lines = text.split('\n').filter(line => line.trim().length > 0);
        console.log(lines);
        console.log(text);

        let currentRef = '';
        const extractedRefs = [];

        for (let line of lines) {
            line = line.trim();

            // Skip section headers and separators
            if (line.includes('===') || line.includes('---') ||
                line.match(/^[A-Z][a-z]+ Format/i) ||
                line.match(/^Sample References/i) ||
                line.match(/^Potentially Problematic/i)) {
                continue;
            }

            // Check if line starts a new reference
            if (this.isNewReference(line)) {
                if (currentRef.trim()) {
                    extractedRefs.push(currentRef.trim());
                }
                currentRef = line;
            } else if (currentRef) {
                // Continuation of current reference
                currentRef += ' ' + line;
            } else {
                // Start of first reference
                currentRef = line;
            }
        }

        // Add last reference
        if (currentRef.trim()) {
            extractedRefs.push(currentRef.trim());
        }

        // Process each extracted reference
        extractedRefs.forEach((refText, index) => {
            const citationStyle = this.detectCitationStyle(refText);
            const parsedData = this.parseReference(refText, citationStyle);

            this.references.push({
                id: index + 1,
                originalText: refText,
                citationStyle: citationStyle,
                parsedData: parsedData,
                validationStatus: null
            });
        });

        this.displayReferences();

        // Enable validate button if references were extracted
        if (this.references.length > 0) {
            document.getElementById('validateBtn').disabled = false;
        }

        // Update button text to "Re-run"
        document.getElementById('extractBtn').textContent = 'Re-run Extraction';
    }

    isNewReference(line) {
        // Check for IEEE numbered format [1], [2], etc.
        if (line.match(/^\[\d+\]/)) return true;

        // Check for author names (Last, F. or Last, First)
        if (line.match(/^[A-Z][a-z]+,\s*[A-Z]/)) return true;

        // Check for common starting patterns
        if (line.match(/^[A-Z][a-z]+,\s*[A-Z]\./)) return true;

        return false;
    }

    detectCitationStyle(refText) {
        // Check for arXiv references first (distinctive pattern)
        // Example: "arXiv preprint arXiv:2303.00752" or just "arXiv:2303.00752"
        if (refText.match(/arXiv\s*preprint\s+arXiv:/i) ||
            refText.match(/arXiv:\d{4}\.\d{4,5}/i) ||
            refText.match(/arxiv\.org\/abs\//i)) {
            return 'arXiv';
        }

        // Check for academic indicators (conference, journal, proceedings, DOI, etc.)
        const hasAcademicIndicators =
            refText.match(/Proceedings|Conference|Symposium|Workshop|Journal|Transactions|IEEE|ACM|CHI|UIST/i) ||
            refText.match(/DOI:/i) ||
            refText.match(/\d{4}[a-z]?\)\./) || // Year) or Yearx). pattern (with optional letter suffix)
            refText.match(/vol\.|pp\./i); // Volume or pages

        // If has URL and "Accessed:" but NO academic indicators, it's a pure URL reference
        if ((refText.match(/https?:\/\//) || refText.match(/www\./)) &&
            refText.match(/Accessed:/i) &&
            !hasAcademicIndicators) {
            return 'URL';
        }

        // IEEE: Starts with [1], [2], etc.
        // Check this BEFORE URL check because IEEE refs can have DOI URLs
        if (refText.match(/^\[\d+\]/)) {
            return 'IEEE';
        }

        // APA: Author, A. A. (Year) or (Yearx). Title...
        // Look for parenthetical year (with optional letter suffix) after author
        if (refText.match(/^[A-Z][a-z]+.*?\(\d{4}[a-z]?\)/)) {
            return 'APA';
        }

        // MLA: Author. "Title." Publication info.
        // Look for quoted title or period after author name (handles both straight " and curly " " quotes)
        if (refText.match(/^[A-Z][a-z]+.*?["""'].*?["""']/) ||
            refText.match(/\.\s*["""'].*?["""']/)) {
            return 'MLA';
        }

        // ACM: Author. Year. Title.
        // Look for year followed by period early in reference
        if (refText.match(/\.\s*\d{4}\.\s*/)) {
            return 'ACM';
        }

        return 'Unknown';
    }

    parseReference(refText, style) {
        const parsed = {
            authors: this.extractAuthors(refText, style),
            year: this.extractYear(refText),
            title: this.extractTitle(refText, style),
            venue: this.extractVenue(refText, style),
            url: style === 'URL' ? this.extractURL(refText) : null,
            accessDate: style === 'URL' ? this.extractAccessDate(refText) : null,
            doi: this.extractDOI(refText), // Extract DOI for all reference types
            arxivID: style === 'arXiv' ? this.extractArxivID(refText) : null,
            arxivURL: style === 'arXiv' ? this.extractArxivURL(refText) : null
        };

        return parsed;
    }

    extractAuthors(refText, style) {
        let authors = 'Unknown';

        try {
            if (style === 'URL') {
                // URL references: extract text before colon or "https"
                const match = refText.match(/^(?:\[\d+\]\s*)?([^:]+?)(?:\s*[-–:]\s*https?:\/\/|:\s*https?:\/\/)/);
                if (match) {
                    authors = match[1].trim();
                    // Remove IEEE numbering if present
                    authors = authors.replace(/^\[\d+\]\s*/, '');
                } else {
                    // Fallback: use "Web Reference"
                    authors = 'Web Reference';
                }
            } else if (style === 'IEEE') {
                // Remove IEEE number prefix first
                let cleanRef = refText.replace(/^\[\d+\]\s*/, '');

                // Check if reference starts with a quoted title (no authors)
                // Example: [14] "Title," in Source, Accessed: ...
                if (cleanRef.match(/^["""']/)) {
                    // Title-first reference: try to extract source after "in"
                    const sourceMatch = cleanRef.match(/["""'][^"""']+["""'],?\s+(?:in\s+)?([^,]+)(?:,\s*Accessed:)?/);
                    if (sourceMatch && sourceMatch[1]) {
                        authors = sourceMatch[1].trim();
                    } else {
                        authors = 'Unknown';
                    }
                } else {
                    // Check for full author format (Last, F., Last2, F., & Last3, F.)
                    // Stop before (Year) or before quoted/unquoted title (handles both straight " and curly " " quotes)
                    // Handle year suffixes like (2009a), (2009b)
                    let match = cleanRef.match(/^(.+?)(?:\s*\(\d{4}[a-z]?\)|\.?\s*["""'])/);
                    if (match) {
                        authors = match[1].trim();
                        // Remove trailing punctuation (period, comma) if present
                        authors = authors.replace(/[,.]$/, '');
                    } else {
                        // Fallback: get everything before year
                        match = cleanRef.match(/^(.+?)\s*\(\d{4}[a-z]?\)/);
                        if (match) {
                            authors = match[1].trim().replace(/[,.]$/, '');
                        }
                    }
                }

                // Clean up et al. and normalize & symbols
                authors = authors.replace(/,?\s*et al\.?/i, ' et al.');
                authors = authors.replace(/\s*&\s*/g, ' & ');
                // Normalize "and" to "&" for consistency (IEEE commonly uses "and")
                authors = authors.replace(/\s+and\s+/g, ' & ');
            } else if (style === 'APA' || style === 'MLA') {
                // APA/MLA: Last, F., Last2, F., & Last3, F. (Year) or (Yearx) where x is letter suffix.
                // Need to capture everything before (Year) including periods in initials
                // Handle year suffixes like (2009a), (2009b) common in APA
                const match = refText.match(/^(.+?)(?:\s*\(\d{4}[a-z]?\))/);
                if (match) {
                    authors = match[1].trim();
                    // Remove trailing period if present
                    authors = authors.replace(/\.\s*$/, '');
                    // Clean up et al. and & symbols
                    authors = authors.replace(/,?\s*et al\.?/i, ' et al.');
                    authors = authors.replace(/\s*&\s*/g, ' & ');
                    // Handle "..." pattern (e.g., "Author1, ... & LastAuthor")
                    authors = authors.replace(/,\s*\.\.\.\s*,\s*/g, ', ... ');
                }
            } else if (style === 'ACM') {
                // ACM: Last, F., Last2, F. and Last3, F. Year.
                const match = refText.match(/^([^.]+(?:\.\s*\d{4})?)/);
                if (match) {
                    authors = match[1].replace(/\.\s*\d{4}/, '').trim();
                }
            } else if (style === 'arXiv') {
                // arXiv: Similar to APA format - Last, F., Last2, F., ..., & Last3, F. (Year) or (Yearx).
                // Need to capture everything before (Year) including periods in initials and "..."
                // Handle year suffixes like (2009a), (2009b)
                const match = refText.match(/^(.+?)(?:\s*\(\d{4}[a-z]?\))/);
                if (match) {
                    authors = match[1].trim();
                    // Remove trailing period if present
                    authors = authors.replace(/\.\s*$/, '');
                    // Clean up et al. and & symbols
                    authors = authors.replace(/,?\s*et al\.?/i, ' et al.');
                    authors = authors.replace(/\s*&\s*/g, ' & ');
                    // Handle "..." pattern (e.g., "Author1, ... & LastAuthor")
                    // Keep the ellipsis as is, just clean up spacing
                    authors = authors.replace(/,\s*\.\.\.\s*,\s*/g, ', ... ');
                }
            }
        } catch (e) {
            console.error('Error extracting authors:', e);
        }

        return authors;
    }

    extractYear(refText) {
        // Look for 4-digit year, optionally followed by a letter suffix (e.g., 2009a, 2009b)
        const match = refText.match(/\b(19|20)\d{2}[a-z]?\b/);
        return match ? match[0] : 'Unknown';
    }

    extractTitle(refText, style) {
        let title = 'Unknown';

        try {
            if (style === 'URL') {
                // URL references: extract text before colon or dash before URL
                // First remove IEEE numbering if present
                let cleanRef = refText.replace(/^\[\d+\]\s*/, '');
                // Extract title (everything before the URL)
                const match = cleanRef.match(/^([^:]+?)(?:\s*[-–:]\s*https?:\/\/|:\s*https?:\/\/)/);
                if (match) {
                    title = match[1].trim();
                } else {
                    // Fallback: extract and clean domain name from URL
                    // Handle URLs with spaces by extracting more text
                    const urlMatch = refText.match(/https?:\/\/(?:www\.\s*)?([a-zA-Z0-9-]+(?:\s*\.\s*[a-zA-Z0-9-]+)*)/);
                    if (urlMatch) {
                        // Clean up spaces from domain
                        title = urlMatch[1].replace(/\s+/g, '');
                    }
                }
            } else if (style === 'IEEE') {
                // IEEE: Try quoted title first (handles both straight " and curly " " quotes)
                let match = refText.match(/["""']([^"""']+)["""']/);
                if (match) {
                    title = match[1].trim();
                } else {
                    // IEEE without quotes (books, some technical reports)
                    // Check if starts with IEEE number, then look for unquoted title
                    const cleanRef = refText.replace(/^\[\d+\]\s*/, '');

                    // Pattern 1: Authors, Title. in Venue (book chapter format)
                    // Example: "R. M. Ryan and E. L. Deci, Self-determination theory: ... in Self-determination theory..."
                    match = cleanRef.match(/^[^,]+,\s+([^.]+?)\.\s+(?:in|In)\s+/);
                    if (match) {
                        title = match[1].trim();
                    } else {
                        // Pattern 2: After (Year). and before venue indicators
                        // Example: (2021). Title. Venue or (2021). Title, Venue
                        match = refText.match(/\(\d{4}[a-z]?\)\.\s*([^.]+?)(?:\.\s*(?:Proceedings|In|in|Journal|IEEE|ACM|Conference)|,\s*(?:vol\.|pp\.|Proceedings|in|In))/);
                        if (match) {
                            title = match[1].trim();
                        } else {
                            // Pattern 3: Simpler - after (year). and before next period or comma
                            match = refText.match(/\(\d{4}[a-z]?\)\.\s*([^.,]+)/);
                            if (match) {
                                title = match[1].trim();
                            }
                        }
                    }
                }
            } else if (style === 'APA') {
                // APA: After (Year) or (Yearx). Title. or Title (italics)
                const match = refText.match(/\(\d{4}[a-z]?\)\.\s*([^.]+)\./);
                if (match) {
                    title = match[1].trim();
                }
            } else if (style === 'MLA') {
                // MLA: Try quoted title first (handles both straight " and curly " " quotes)
                let match = refText.match(/["""']([^"""']+)["""']/);
                if (match) {
                    title = match[1].trim();
                } else {
                    // MLA without quotes: after author and before venue
                    match = refText.match(/\.\s*([^.]+?)\.\s*[A-Z]/);
                    if (match) {
                        title = match[1].trim();
                    }
                }
            } else if (style === 'ACM') {
                // ACM: After Year. Title.
                const match = refText.match(/\d{4}\.\s*([^.]+)\./);
                if (match) {
                    title = match[1].trim();
                }
            } else if (style === 'arXiv') {
                // arXiv: After (Year) or (Yearx). Title. arXiv preprint
                // Pattern: (Year). Title. arXiv
                const match = refText.match(/\(\d{4}[a-z]?\)\.\s*([^.]+?)\.\s*arXiv/i);
                if (match) {
                    title = match[1].trim();
                } else {
                    // Fallback: try without requiring period before arXiv
                    const fallbackMatch = refText.match(/\(\d{4}[a-z]?\)\.\s*([^.]+)/);
                    if (fallbackMatch) {
                        title = fallbackMatch[1].trim();
                        // Remove "arXiv preprint" if it got included
                        title = title.replace(/\s*arXiv\s+preprint.*/i, '');
                    }
                }
            }

            // Universal fallback: try to find text after (year) or (yearx) pattern
            if (title === 'Unknown') {
                const match = refText.match(/\(\d{4}[a-z]?\)\.\s*([^.]+)\./);
                if (match) {
                    title = match[1].trim();
                }
            }
        } catch (e) {
            console.error('Error extracting title:', e);
        }

        return title;
    }

    extractVenue(refText, style) {
        // For arXiv references, always return "arXiv"
        if (style === 'arXiv') {
            return 'arXiv';
        }

        // Try to extract publication venue
        const patterns = [
            // Pattern 1: "in" followed by venue name (conference papers, book chapters)
            // Example: "in Extended Abstracts of the 2022 CHI Conference..."
            // Example: "in Self-determination theory: Basic psychological needs..."
            /,?\s*(?:in|In)\s+([^,]+?)(?:,\s*(?:in|In|vol\.|pp\.|New York|Accessed:|doi:|DOI:|\d{4}))/i,

            // Pattern 2: Quoted journal/venue name before "vol."
            // Example: "Title," Journal Name, vol. 27
            /["""'][^"""']+["""'],?\s+([^,]+?)(?:,\s*vol\.)/i,

            // Pattern 3: Proceedings of... (capture full title)
            /Proceedings of the [^.()\d]+(?:Conference|Symposium|Workshop)[^.()]*(?:\([^)]+\))?/i,
            /Proceedings of [^.()\d]+(?:Conference|Symposium|Workshop)[^.()]*(?:\([^)]+\))?/i,

            // Pattern 4: Journal names with standard keywords
            /(?:Journal of|Transactions on)[^,.()]+/i,

            // Pattern 5: Well-known venues
            /(?:Nature|Science|IEEE|ACM|Proceedings)[^,.()]+/,

            // Pattern 6: After title and before vol. (IEEE format)
            // Example: "Title," Convergence, vol. 27
            /["""'][^"""']+["""'],?\s+([A-Z][^,]+?)(?:,\s*vol\.)/i,

            // Pattern 7: General "in" pattern for any capitalized venue
            /(?:in|In)\s+([A-Z][^,.]+?)(?:,|\.|$)/
        ];

        for (let pattern of patterns) {
            const match = refText.match(pattern);
            if (match) {
                let venue = match[1] || match[0];
                venue = venue.trim();
                // Clean up "in " or "In " prefix
                venue = venue.replace(/^(?:in|In)\s+/, '');
                // Remove trailing punctuation
                venue = venue.replace(/[,.]$/, '');
                // If venue is too long (> 200 chars), it's probably wrong
                if (venue.length > 0 && venue.length < 200) {
                    return venue;
                }
            }
        }

        return 'Unknown';
    }

    extractURL(refText) {
        // Extract URL from reference, handling potential spaces/breaks in the URL
        // Match from https?:// until we hit clear delimiters

        // Use non-greedy matching to capture URL (including spaces) until ". Accessed:" or end
        // The period before "Accessed:" is NOT part of the URL
        let match = refText.match(/https?:\/\/.*?(?=\.\s*Accessed:|$)/i);

        if (match) {
            let url = match[0];

            // Fix broken URLs by removing spaces FIRST (before removing punctuation)
            // Common patterns from line breaks:
            // "www. com" → "www.com"
            // "example. com" → "example.com"
            // "tum- blr" → "tumblr" (hyphen at end of line)
            url = url.replace(/\.\s+/g, '.');  // Remove spaces after periods
            url = url.replace(/\/\s+/g, '/');  // Remove spaces after slashes
            url = url.replace(/-\s+/g, '');    // Remove spaces after hyphens (line breaks)
            url = url.replace(/\s+/g, '');     // Remove any remaining spaces

            // Remove trailing punctuation and whitespace
            url = url.replace(/[.,;:)\]\s]+$/, '');

            return url;
        }

        return null;
    }

    extractAccessDate(refText) {
        // Extract access date from reference
        const match = refText.match(/Accessed:\s*(\d{4}-\d{2}-\d{2})/i);
        if (match) {
            return match[1];
        }
        return 'Unknown';
    }

    extractDOI(refText) {
        // Extract DOI from reference
        // DOI can appear as:
        // 1. DOI:https://doi.org/10.1016/j.addma.2021.102109
        // 2. https://doi.org/10.1016/j.addma.2021.102109
        // 3. DOI:10.1016/j.addma.2021.102109
        // 4. doi:10.1016/j.addma.2021.102109
        // May have spaces due to line breaks: "https://doi. org/..."

        // Try to match full DOI URL (allowing spaces in URL due to line breaks)
        let match = refText.match(/https?:\/\/doi\s*\.\s*org\/[^\s,;]+/i);
        if (match) {
            let doi = match[0];
            // Clean up spaces and trailing punctuation
            doi = doi.replace(/\s+/g, ''); // Remove all spaces
            doi = doi.replace(/\.\s*$/, ''); // Remove trailing period
            return doi;
        }

        // Try to match DOI identifier after "DOI:" prefix
        match = refText.match(/DOI:\s*(https?:\/\/[^\s,;]+|10\.\d{4,}\/[^\s,;.]+)/i);
        if (match) {
            let doi = match[1];
            // If it's already a URL, clean spaces
            if (doi.toLowerCase().startsWith('http')) {
                doi = doi.replace(/\s+/g, '');
                doi = doi.replace(/\.\s*$/, '');
                return doi;
            }
            // Otherwise, construct the DOI URL
            return `https://doi.org/${doi}`;
        }

        // Try to match standalone DOI pattern (10.xxxx/xxxxx)
        match = refText.match(/\b(10\.\d{4,}\/[^\s,;.]+)/);
        if (match) {
            return `https://doi.org/${match[1]}`;
        }

        return null;
    }

    extractArxivID(refText) {
        // Extract arXiv ID from reference
        // arXiv IDs can appear as:
        // 1. arXiv:2303.00752
        // 2. arXiv preprint arXiv:2303.00752
        // 3. In URL: https://arxiv.org/abs/2303.00752
        // Format: YYMM.NNNNN or YYMM.NNNN (4-5 digits after the period)

        // Try to match arXiv: prefix pattern
        let match = refText.match(/arXiv:\s*(\d{4}\.\d{4,5})/i);
        if (match) {
            return match[1];
        }

        // Try to match from URL
        match = refText.match(/arxiv\.org\/abs\/(\d{4}\.\d{4,5})/i);
        if (match) {
            return match[1];
        }

        return null;
    }

    extractArxivURL(refText) {
        // Extract arXiv URL from reference
        // Example: https://arxiv.org/abs/2303.00752

        // Try to match full arXiv URL
        let match = refText.match(/https?:\/\/arxiv\.org\/abs\/\d{4}\.\d{4,5}/i);
        if (match) {
            return match[0];
        }

        // If we have arXiv ID but no URL, construct the URL
        const arxivID = this.extractArxivID(refText);
        if (arxivID) {
            return `https://arxiv.org/abs/${arxivID}`;
        }

        return null;
    }

    displayReferences() {
        const resultsSection = document.getElementById('resultsSection');
        resultsSection.innerHTML = '';

        if (this.references.length === 0) {
            resultsSection.innerHTML = `
                <div class="empty-state">
                    <div class="empty-state-icon">📚</div>
                    <p>No references extracted</p>
                    <p style="font-size: 0.9em; margin-top: 10px;">Check your input text and try again</p>
                </div>
            `;
            return;
        }

        // Show statistics section
        document.getElementById('statsSection').style.display = 'block';
        document.getElementById('totalCount').textContent = this.references.length;

        // Display each reference
        this.references.forEach((ref) => {
            const refElement = this.createReferenceElement(ref);
            resultsSection.appendChild(refElement);
        });
    }

    createReferenceElement(ref) {
        const div = document.createElement('div');
        div.className = 'reference-item';
        div.id = `ref-${ref.id}`;

        let html = `
            <div class="reference-header">
                <span class="reference-number">Reference #${ref.id}</span>
                <span class="citation-style">${ref.citationStyle}</span>
            </div>
            <div class="reference-text">${this.escapeHtml(ref.originalText)}</div>
            <div class="parsed-data">
        `;

        // For URL references, show editable fields
        if (ref.citationStyle === 'URL') {
            html += `
                <div class="parsed-field">
                    <span class="field-label">Source:</span>
                    <input type="text"
                           id="authors-${ref.id}"
                           value="${this.escapeHtml(ref.parsedData.authors)}"
                           style="width: 70%; padding: 4px 8px; border: 1px solid #ddd; border-radius: 4px; font-size: 0.9em;"
                           placeholder="Enter source/author">
                </div>
                <div class="parsed-field">
                    <span class="field-label">Title:</span>
                    <input type="text"
                           id="title-${ref.id}"
                           value="${this.escapeHtml(ref.parsedData.title)}"
                           style="width: 70%; padding: 4px 8px; border: 1px solid #ddd; border-radius: 4px; font-size: 0.9em;"
                           placeholder="Enter title">
                </div>
            `;
            if (ref.parsedData.url) {
                html += `
                    <div class="parsed-field">
                        <span class="field-label">URL:</span>
                        <input type="text"
                               id="url-${ref.id}"
                               value="${this.escapeHtml(ref.parsedData.url)}"
                               style="width: 70%; padding: 4px 8px; border: 1px solid #ddd; border-radius: 4px; font-size: 0.9em;"
                               placeholder="Enter URL">
                    </div>
                `;
            }
            if (ref.parsedData.accessDate) {
                html += `
                    <div class="parsed-field">
                        <span class="field-label">Accessed:</span>
                        <input type="text"
                               id="accessDate-${ref.id}"
                               value="${ref.parsedData.accessDate}"
                               style="width: 150px; padding: 4px 8px; border: 1px solid #ddd; border-radius: 4px; font-size: 0.9em;"
                               placeholder="YYYY-MM-DD">
                    </div>
                `;
            }
        } else {
            // For academic references, all fields editable
            html += `
                <div class="parsed-field">
                    <span class="field-label">Authors:</span>
                    <input type="text"
                           id="authors-${ref.id}"
                           value="${this.escapeHtml(ref.parsedData.authors)}"
                           style="width: 70%; padding: 4px 8px; border: 1px solid #ddd; border-radius: 4px; font-size: 0.9em;"
                           placeholder="Enter authors">
                </div>
                <div class="parsed-field">
                    <span class="field-label">Year:</span>
                    <input type="text"
                           id="year-${ref.id}"
                           value="${ref.parsedData.year}"
                           style="width: 100px; padding: 4px 8px; border: 1px solid #ddd; border-radius: 4px; font-size: 0.9em;"
                           placeholder="Year">
                </div>
                <div class="parsed-field">
                    <span class="field-label">Title:</span>
                    <input type="text"
                           id="title-${ref.id}"
                           value="${this.escapeHtml(ref.parsedData.title)}"
                           style="width: 70%; padding: 4px 8px; border: 1px solid #ddd; border-radius: 4px; font-size: 0.9em;"
                           placeholder="Enter title">
                </div>
                <div class="parsed-field">
                    <span class="field-label">Venue:</span>
                    <input type="text"
                           id="venue-${ref.id}"
                           value="${this.escapeHtml(ref.parsedData.venue)}"
                           style="width: 70%; padding: 4px 8px; border: 1px solid #ddd; border-radius: 4px; font-size: 0.9em;"
                           placeholder="Enter venue">
                </div>
            `;
        }

        // Add DOI if available (for both URL and academic references) - editable
        if (ref.parsedData.doi || ref.citationStyle !== 'URL') {
            const doiValue = ref.parsedData.doi || '';
            html += `
                <div class="parsed-field">
                    <span class="field-label">DOI:</span>
                    <input type="text"
                           id="doi-${ref.id}"
                           value="${this.escapeHtml(doiValue)}"
                           style="width: 70%; padding: 4px 8px; border: 1px solid #ddd; border-radius: 4px; font-size: 0.9em;"
                           placeholder="Enter DOI URL (e.g., https://doi.org/10.1234/example)">
                </div>
            `;
        }

        // Add arXiv ID and URL if available (for arXiv references) - editable
        if (ref.citationStyle === 'arXiv') {
            const arxivIDValue = ref.parsedData.arxivID || '';
            const arxivURLValue = ref.parsedData.arxivURL || '';
            html += `
                <div class="parsed-field">
                    <span class="field-label">arXiv ID:</span>
                    <input type="text"
                           id="arxivID-${ref.id}"
                           value="${this.escapeHtml(arxivIDValue)}"
                           style="width: 150px; padding: 4px 8px; border: 1px solid #ddd; border-radius: 4px; font-size: 0.9em;"
                           placeholder="e.g., 2303.00752">
                </div>
                <div class="parsed-field">
                    <span class="field-label">arXiv URL:</span>
                    <input type="text"
                           id="arxivURL-${ref.id}"
                           value="${this.escapeHtml(arxivURLValue)}"
                           style="width: 70%; padding: 4px 8px; border: 1px solid #ddd; border-radius: 4px; font-size: 0.9em;"
                           placeholder="e.g., https://arxiv.org/abs/2303.00752">
                </div>
            `;
        }

        html += `</div>`;

        // Add validate/re-validate button for each reference (always visible)
        const isValidated = ref.validationStatus !== null;
        const buttonText = isValidated ? '🔄 Re-validate This Reference' : '✓ Validate This Reference';
        const buttonId = `validate-btn-${ref.id}`;

        html += `
            <div style="margin: 10px 0;">
                <button id="${buttonId}"
                        onclick="window.appInstance.validateSingleReferenceByID(${ref.id})"
                        style="padding: 8px 16px; background: #667eea; color: white; border: none; border-radius: 4px; cursor: pointer; font-size: 0.9em; font-weight: 500; box-shadow: 0 2px 4px rgba(0,0,0,0.1);">
                    ${buttonText}
                </button>
                <span id="validate-status-${ref.id}" style="margin-left: 10px; font-size: 0.9em; color: #666;"></span>
            </div>
        `;

        // Add validation status if available
        if (ref.validationStatus) {
            html += this.createValidationStatusHtml(ref);
        }

        div.innerHTML = html;
        return div;
    }

    createValidationStatusHtml(ref) {
        const status = ref.validationStatus;
        let statusClass = '';
        let statusText = '';
        let icon = '';

        if (status.status === 'checking') {
            statusClass = 'status-checking';
            statusText = 'Checking...';
            icon = '<div class="spinner"></div>';
        } else if (status.status === 'valid') {
            statusClass = 'status-valid';
            statusText = `✓ Valid - Found in ${status.source}`;
            icon = '✓';
        } else if (status.status === 'suspicious') {
            statusClass = 'status-suspicious';
            statusText = '⚠ Suspicious - Not found or issues detected';
            icon = '⚠';
        } else if (status.status === 'unverified') {
            statusClass = 'status-unverified';
            statusText = '✗ Unverified - Could not validate';
            icon = '✗';
        }

        let html = `
            <div class="validation-status ${statusClass}">
                <span>${icon}</span>
                <span>${statusText}</span>
            </div>
        `;

        // If title mismatch detected, show prominent warning
        if (status.titleMismatch) {
            html += `<div style="margin-top: 15px; padding: 15px; background: #f8d7da; border: 2px solid #dc3545; border-radius: 6px;">`;
            html += `<div style="font-weight: 700; color: #721c24; font-size: 1.1em; margin-bottom: 8px;">🚨 FAKE REFERENCE DETECTED</div>`;
            html += `<div style="color: #721c24; margin-bottom: 10px;">The title in this reference does not match the paper linked by the DOI. This is a common pattern in fabricated references.</div>`;
            html += `<div style="font-weight: 600; margin-top: 10px;">Recommendation:</div>`;
            html += `<div style="color: #721c24;">• Verify this reference manually</div>`;
            html += `<div style="color: #721c24;">• Check if the correct DOI is cited</div>`;
            html += `<div style="color: #721c24;">• Cross-reference with the original source</div>`;
            html += `</div>`;
        }

        // If dual validation was performed, show detailed results
        if (status.paperCheck && status.doiCheck) {
            html += `<div class="dual-validation-details" style="margin-top: 10px; padding: 10px; background: #f8f9fa; border-radius: 4px;">`;
            html += `<div style="font-weight: 600; margin-bottom: 8px;">Detailed Validation:</div>`;

            // Paper check result
            const paperIcon = status.paperCheck.status === 'valid' ? '✓' :
                            status.paperCheck.status === 'suspicious' ? '⚠' : '✗';
            const paperClass = status.paperCheck.status === 'valid' ? 'color: #155724' :
                              status.paperCheck.status === 'suspicious' ? 'color: #856404' : 'color: #721c24';
            html += `<div style="margin: 5px 0;"><span style="${paperClass}">${paperIcon}</span> <strong>Paper Check:</strong> ${this.escapeHtml(status.paperCheck.details)}</div>`;

            // DOI/arXiv check result - determine label based on sourceType
            const checkLabel = status.sourceType === 'arXiv' ? 'arXiv Check' : 'DOI Check';
            const doiIcon = status.doiCheck.status === 'valid' ? '✓' :
                          status.doiCheck.status === 'suspicious' ? '⚠' : '✗';
            const doiClass = status.doiCheck.status === 'valid' ? 'color: #155724' :
                            status.doiCheck.status === 'suspicious' ? 'color: #856404' : 'color: #721c24';
            html += `<div style="margin: 5px 0;"><span style="${doiClass}">${doiIcon}</span> <strong>${checkLabel}:</strong> ${this.escapeHtml(status.doiCheck.details)}</div>`;

            // Show title similarity if available
            if (status.doiCheck.similarity !== undefined) {
                const similarityPercent = (status.doiCheck.similarity * 100).toFixed(0);
                const similarityColor = status.doiCheck.similarity > 0.7 ? '#155724' : '#721c24';
                html += `<div style="margin: 5px 0; color: ${similarityColor};"><strong>Title Similarity:</strong> ${similarityPercent}%</div>`;
            }

            // Show arXiv abstract if available
            if (status.sourceType === 'arXiv' && status.doiCheck.arxivMetadata && status.doiCheck.arxivMetadata.abstract) {
                const abstract = status.doiCheck.arxivMetadata.abstract;
                const truncatedAbstract = abstract.length > 300 ? abstract.substring(0, 300) + '...' : abstract;
                html += `<div style="margin-top: 10px; padding: 8px; background: #f0f0f0; border-left: 3px solid #667eea; border-radius: 3px;">`;
                html += `<div style="font-weight: 600; color: #667eea; margin-bottom: 4px;">arXiv Paper Abstract:</div>`;
                html += `<div style="font-size: 0.9em; color: #333; line-height: 1.4;">${this.escapeHtml(truncatedAbstract)}</div>`;
                html += `</div>`;
            }

            html += `</div>`;
        }

        // Add verification links
        html += `<div class="verification-links">`;

        if (ref.citationStyle === 'URL' && ref.parsedData.url) {
            // For URL references, provide direct link and Google search for the URL
            const urlEncoded = encodeURIComponent(ref.parsedData.url);
            const titleEncoded = encodeURIComponent(ref.parsedData.title);

            html += `
                <a href="${this.escapeHtml(ref.parsedData.url)}"
                   target="_blank"
                   class="verification-link">🔗 Visit URL</a>
                <a href="https://www.google.com/search?q=${urlEncoded}"
                   target="_blank"
                   class="verification-link">🔍 Search URL on Google</a>
                <a href="https://www.google.com/search?q=${titleEncoded}"
                   target="_blank"
                   class="verification-link">🌐 Search Title on Google</a>
            `;
        } else {
            // For academic references, provide academic database links
            const searchTitle = encodeURIComponent(ref.parsedData.title);
            const searchQuery = encodeURIComponent(`${ref.parsedData.title} ${ref.parsedData.authors} ${ref.parsedData.year}`);

            html += `
                <a href="https://www.semanticscholar.org/search?q=${searchTitle}"
                   target="_blank"
                   class="verification-link">🔍 Semantic Scholar</a>
                <a href="https://scholar.google.com/scholar?q=${searchQuery}"
                   target="_blank"
                   class="verification-link">🎓 Google Scholar</a>
                <a href="https://www.google.com/search?q=${searchQuery}"
                   target="_blank"
                   class="verification-link">🌐 Google Search</a>
            `;
        }

        html += `</div>`;

        if (status.details) {
            html += `<div class="progress-info">${status.details}</div>`;
        }

        return html;
    }

    async validateReferences() {
        if (this.references.length === 0) {
            alert('No references to validate!');
            return;
        }

        // Disable validate button during processing
        const validateBtn = document.getElementById('validateBtn');
        validateBtn.disabled = true;
        validateBtn.innerHTML = '<div class="spinner"></div> Validating...';

        // Reset statistics
        let validCount = 0;
        let suspiciousCount = 0;
        let unverifiedCount = 0;

        // Validate each reference sequentially with progressive display
        for (let i = 0; i < this.references.length; i++) {
            const ref = this.references[i];

            // Update UI to show checking status
            ref.validationStatus = {
                status: 'checking',
                details: `Validating reference ${i + 1} of ${this.references.length}...`
            };
            this.updateReferenceDisplay(ref);

            // Perform validation
            const result = await this.validateSingleReference(ref);
            ref.validationStatus = result;

            // Update statistics
            if (result.status === 'valid') validCount++;
            else if (result.status === 'suspicious') suspiciousCount++;
            else if (result.status === 'unverified') unverifiedCount++;

            // Update UI immediately with result
            this.updateReferenceDisplay(ref);
            this.updateStatistics(validCount, suspiciousCount, unverifiedCount);

            // Delay between requests to avoid rate limiting and blocking
            // Longer delay for URL checks and dual validation
            let delayTime;
            if (ref.citationStyle === 'URL') {
                delayTime = 2000; // URL references
            } else if (ref.citationStyle === 'arXiv') {
                delayTime = 2000; // Dual validation (paper + arXiv URL)
            } else if (ref.parsedData.doi) {
                delayTime = 2000; // Dual validation (paper + DOI)
            } else {
                delayTime = 1500; // Single validation (paper only)
            }
            await this.delay(delayTime);
        }

        // Re-enable validate button
        validateBtn.disabled = false;
        validateBtn.innerHTML = 'Re-validate';
    }

    async validateSingleReference(ref) {
        try {
            // For URL references, only check if the URL exists
            if (ref.citationStyle === 'URL') {
                const result = await this.checkURL(ref);
                return result;
            } else if (ref.citationStyle === 'arXiv') {
                // For arXiv references: dual validation (paper + arXiv URL)

                // Check 1: Verify paper exists using Semantic Scholar
                const paperResult = await this.checkSemanticScholar(ref);

                // Short delay between checks
                await this.delay(500);

                // Check 2: Verify arXiv URL exists
                const arxivResult = await this.checkArxivURL(ref);

                // Combine results (similar to DOI dual validation)
                return this.combineDualValidation(paperResult, arxivResult, 'arXiv');
            } else {
                // For academic references
                const hasDOI = ref.parsedData.doi !== null;

                if (hasDOI) {
                    // Dual validation: Check both paper and DOI URL

                    // Check 1: Verify paper exists using Semantic Scholar
                    const paperResult = await this.checkSemanticScholar(ref);

                    // Short delay between checks
                    await this.delay(500);

                    // Check 2: Verify DOI URL exists
                    const doiResult = await this.checkDOIURL(ref);

                    // Combine results
                    return this.combineDualValidation(paperResult, doiResult);
                } else {
                    // No DOI: only check paper using Semantic Scholar
                    const result = await this.checkSemanticScholar(ref);
                    return result;
                }
            }
        } catch (error) {
            console.error('Validation error:', error);
            return {
                status: 'unverified',
                source: 'Error',
                details: 'Error during validation: ' + error.message
            };
        }
    }

    async validateSingleReferenceByID(refId) {
        // Find the reference by ID
        const ref = this.references.find(r => r.id === refId);
        if (!ref) {
            console.error('Reference not found:', refId);
            return;
        }

        // Get the button and status span
        const validateBtn = document.getElementById(`validate-btn-${refId}`);
        const statusSpan = document.getElementById(`validate-status-${refId}`);

        // Check if this is first-time validation or re-validation
        const isRevalidation = ref.validationStatus !== null;

        try {
            // Disable button during validation
            if (validateBtn) {
                validateBtn.disabled = true;
                validateBtn.textContent = isRevalidation ? '⏳ Re-validating...' : '⏳ Validating...';
            }
            if (statusSpan) {
                statusSpan.textContent = '';
            }

            // Read edited values from ALL input fields
            const authorsInput = document.getElementById(`authors-${refId}`);
            const yearInput = document.getElementById(`year-${refId}`);
            const titleInput = document.getElementById(`title-${refId}`);
            const venueInput = document.getElementById(`venue-${refId}`);
            const doiInput = document.getElementById(`doi-${refId}`);
            const urlInput = document.getElementById(`url-${refId}`);
            const accessDateInput = document.getElementById(`accessDate-${refId}`);
            const arxivIDInput = document.getElementById(`arxivID-${refId}`);
            const arxivURLInput = document.getElementById(`arxivURL-${refId}`);

            // Update ref.parsedData with edited values (only if field exists and has value)
            if (authorsInput) {
                const newAuthors = authorsInput.value.trim();
                if (newAuthors) {
                    ref.parsedData.authors = newAuthors;
                }
            }

            if (yearInput) {
                const newYear = yearInput.value.trim();
                if (newYear) {
                    ref.parsedData.year = newYear;
                }
            }

            if (titleInput) {
                const newTitle = titleInput.value.trim();
                if (newTitle) {
                    ref.parsedData.title = newTitle;
                }
            }

            if (venueInput) {
                const newVenue = venueInput.value.trim();
                if (newVenue) {
                    ref.parsedData.venue = newVenue;
                }
            }

            if (doiInput) {
                const newDOI = doiInput.value.trim();
                // Allow empty DOI (user might want to remove it)
                ref.parsedData.doi = newDOI || null;
            }

            if (urlInput) {
                const newURL = urlInput.value.trim();
                if (newURL) {
                    ref.parsedData.url = newURL;
                }
            }

            if (accessDateInput) {
                const newAccessDate = accessDateInput.value.trim();
                if (newAccessDate) {
                    ref.parsedData.accessDate = newAccessDate;
                }
            }

            if (arxivIDInput) {
                const newArxivID = arxivIDInput.value.trim();
                ref.parsedData.arxivID = newArxivID || null;
            }

            if (arxivURLInput) {
                const newArxivURL = arxivURLInput.value.trim();
                ref.parsedData.arxivURL = newArxivURL || null;
            }

            // Show checking status
            ref.validationStatus = {
                status: 'checking',
                details: isRevalidation ? 'Re-validating with updated data...' : 'Validating reference...'
            };
            this.updateReferenceDisplay(ref);

            // Perform validation
            const result = await this.validateSingleReference(ref);
            ref.validationStatus = result;

            // Update UI with result
            this.updateReferenceDisplay(ref);

            // Recalculate statistics (always recalculate to ensure accuracy)
            this.recalculateStatistics();

            // Show success message
            if (statusSpan) {
                statusSpan.textContent = isRevalidation ? '✓ Re-validated' : '✓ Validated';
                statusSpan.style.color = '#28a745';
                setTimeout(() => {
                    statusSpan.textContent = '';
                }, 3000);
            }

        } catch (error) {
            console.error('Validation error:', error);

            // Show error message
            if (statusSpan) {
                statusSpan.textContent = '✗ Error: ' + error.message;
                statusSpan.style.color = '#dc3545';
            }

            // Update validation status to show error
            ref.validationStatus = {
                status: 'unverified',
                source: 'Error',
                details: 'Validation error: ' + error.message
            };
            this.updateReferenceDisplay(ref);

            // Still recalculate statistics even on error
            this.recalculateStatistics();

        } finally {
            // Re-enable button with appropriate text
            if (validateBtn) {
                validateBtn.disabled = false;
                validateBtn.textContent = '🔄 Re-validate This Reference';
            }
        }
    }

    recalculateStatistics() {
        // Recalculate statistics from all references
        let validCount = 0;
        let suspiciousCount = 0;
        let unverifiedCount = 0;

        this.references.forEach(ref => {
            if (ref.validationStatus) {
                if (ref.validationStatus.status === 'valid') {
                    validCount++;
                } else if (ref.validationStatus.status === 'suspicious') {
                    suspiciousCount++;
                } else if (ref.validationStatus.status === 'unverified') {
                    unverifiedCount++;
                }
            }
        });

        // Update statistics display
        this.updateStatistics(validCount, suspiciousCount, unverifiedCount);
    }

    async checkSemanticScholar(ref) {
        try {
            // Use Semantic Scholar API to search for the paper
            const title = ref.parsedData.title;

            if (title === 'Unknown' || title.length < 10) {
                return {
                    status: 'suspicious',
                    source: 'Parse Error',
                    details: 'Could not extract title for validation'
                };
            }

            // Search by title
            const searchUrl = `https://api.semanticscholar.org/graph/v1/paper/search?query=${encodeURIComponent(title)}&limit=5`;

            let response = null;

            // Try direct fetch first
            try {
                response = await fetch(searchUrl, {
                    method: 'GET',
                    headers: {
                        'Accept': 'application/json'
                    }
                });
            } catch (directError) {
                // If CORS error, try with CORS proxy
                console.log('Direct Semantic Scholar API call failed, trying CORS proxy...', directError.message);

                try {
                    const corsProxyURL = `https://corsproxy.io/?${encodeURIComponent(searchUrl)}`;
                    response = await fetch(corsProxyURL, {
                        method: 'GET'
                    });
                    console.log('Successfully fetched via CORS proxy');
                } catch (proxyError) {
                    console.error('CORS proxy also failed:', proxyError);
                    throw directError; // Throw original error
                }
            }

            if (!response.ok) {
                if (response.status === 429) {
                    return {
                        status: 'unverified',
                        source: 'Rate Limited',
                        details: 'Too many requests. Please try manual verification.'
                    };
                }
                throw new Error(`API returned status ${response.status}`);
            }

            const data = await response.json();

            if (data.data && data.data.length > 0) {
                // Check if any result is a close match
                const closeMatch = data.data.find(paper => {
                    const similarity = this.calculateTitleSimilarity(
                        title.toLowerCase(),
                        paper.title.toLowerCase()
                    );
                    return similarity > 0.7; // 70% similarity threshold
                });

                if (closeMatch) {
                    // Check year if available
                    const refYear = parseInt(ref.parsedData.year);
                    const paperYear = closeMatch.year;

                    if (refYear && paperYear && Math.abs(refYear - paperYear) > 1) {
                        return {
                            status: 'suspicious',
                            source: 'Semantic Scholar',
                            details: `Found paper but year mismatch (found: ${paperYear}, expected: ${refYear})`
                        };
                    }

                    return {
                        status: 'valid',
                        source: 'Semantic Scholar',
                        details: `Matched: "${closeMatch.title}" (${closeMatch.year})`
                    };
                }
            }

            // No match found
            return {
                status: 'suspicious',
                source: 'Not Found',
                details: 'Paper not found in Semantic Scholar database'
            };

        } catch (error) {
            console.error('Semantic Scholar API error:', error);

            // Provide more helpful error messages
            let errorDetails = '';

            if (error.message.includes('Failed to fetch') || error.message.includes('Load failed') || error.message.includes('CORS')) {
                errorDetails = 'CORS policy blocked the request to Semantic Scholar. This commonly occurs when testing from localhost (127.0.0.1:8000). Both direct API call and CORS proxy failed. Please verify the reference manually using the verification links below.';
            } else if (error.message.includes('NetworkError')) {
                errorDetails = 'Network connection failed. Semantic Scholar API may be temporarily unavailable. Please try again later or verify manually.';
            } else {
                errorDetails = `Unable to connect to Semantic Scholar: ${error.message}. Please use manual verification.`;
            }

            return {
                status: 'unverified',
                source: 'CORS Blocked',
                details: errorDetails,
                manualVerificationRequired: true
            };
        }
    }

    async checkURL(ref) {
        try {
            const url = ref.parsedData.url;

            if (!url) {
                return {
                    status: 'suspicious',
                    source: 'No URL',
                    details: 'Could not extract URL from reference'
                };
            }

            // Try to fetch the URL directly to check if it exists
            // Note: This may be blocked by CORS, but we'll try
            let directCheckResult = null;
            try {
                const controller = new AbortController();
                const timeoutId = setTimeout(() => controller.abort(), 5000); // 5 second timeout

                const response = await fetch(url, {
                    method: 'HEAD', // Use HEAD to avoid downloading full content
                    signal: controller.signal,
                    mode: 'no-cors' // This allows the request but limits response info
                });

                clearTimeout(timeoutId);

                // Note: With no-cors, we can't read the status, but if it doesn't throw, the URL is reachable
                directCheckResult = {
                    reachable: true
                };
            } catch (fetchError) {
                // Fetch failed - could be CORS, network error, or URL doesn't exist
                directCheckResult = {
                    reachable: false,
                    error: fetchError.message
                };
            }

            // Use Google Search as additional verification
            // We can't actually query Google programmatically, but we can check if the URL is well-formed
            const urlPattern = /^https?:\/\/(www\.)?[-a-zA-Z0-9@:%._\+~#=]{1,256}\.[a-zA-Z0-9()]{1,6}\b([-a-zA-Z0-9()@:%_\+.~#?&//=]*)$/;
            const isWellFormed = urlPattern.test(url);

            if (!isWellFormed) {
                return {
                    status: 'suspicious',
                    source: 'Invalid URL',
                    details: 'URL format appears to be invalid'
                };
            }

            // Check if URL appears to be accessible
            if (directCheckResult.reachable) {
                return {
                    status: 'valid',
                    source: 'URL Check',
                    details: 'URL appears to be accessible'
                };
            } else {
                // URL check failed, but this could be due to CORS or firewall
                // Mark as suspicious rather than unverified
                return {
                    status: 'suspicious',
                    source: 'URL Check',
                    details: 'Could not verify URL accessibility (may be blocked by CORS or firewall). Please check manually.'
                };
            }

        } catch (error) {
            console.error('URL validation error:', error);
            return {
                status: 'unverified',
                source: 'Error',
                details: 'Error checking URL: ' + error.message
            };
        }
    }

    async checkDOIURL(ref) {
        // Check if DOI URL exists and fetch metadata to compare with reference
        try {
            const doiURL = ref.parsedData.doi;

            if (!doiURL) {
                return {
                    status: 'unverified',
                    source: 'No DOI',
                    details: 'No DOI found to validate'
                };
            }

            // Extract DOI identifier from URL (e.g., "10.1016/j.jbusres.2023.113847")
            const doiMatch = doiURL.match(/10\.\d{4,}\/[^\s]+$/);
            if (!doiMatch) {
                return {
                    status: 'suspicious',
                    source: 'Invalid DOI',
                    details: 'DOI URL format appears to be invalid'
                };
            }

            const doiIdentifier = doiMatch[0];

            // Fetch DOI metadata from CrossRef API
            const metadata = await this.fetchDOIMetadata(doiIdentifier);

            if (!metadata) {
                return {
                    status: 'suspicious',
                    source: 'DOI Not Found',
                    details: 'DOI does not exist in CrossRef database'
                };
            }

            // Compare reference title with DOI metadata title
            const referenceTitle = ref.parsedData.title;
            const doiTitle = metadata.title;

            const titleSimilarity = this.calculateTitleSimilarity(referenceTitle, doiTitle);

            // Check if titles match (>70% similarity threshold)
            if (titleSimilarity > 0.7) {
                return {
                    status: 'valid',
                    source: 'DOI Check',
                    details: `DOI verified. Matched title: "${doiTitle.substring(0, 80)}${doiTitle.length > 80 ? '...' : ''}"`,
                    doiMetadata: metadata,
                    titleMatch: true,
                    similarity: titleSimilarity
                };
            } else {
                // Title mismatch - likely fake reference!
                return {
                    status: 'suspicious',
                    source: 'DOI Mismatch',
                    details: `⚠ MISMATCH: Reference title differs from DOI paper.\nDOI paper: "${doiTitle.substring(0, 100)}${doiTitle.length > 100 ? '...' : ''}"\nSimilarity: ${(titleSimilarity * 100).toFixed(0)}%`,
                    doiMetadata: metadata,
                    titleMatch: false,
                    similarity: titleSimilarity
                };
            }

        } catch (error) {
            console.error('DOI validation error:', error);
            return {
                status: 'unverified',
                source: 'Error',
                details: 'Error checking DOI: ' + error.message
            };
        }
    }

    async fetchDOIMetadata(doiIdentifier) {
        // Fetch metadata from CrossRef API
        try {
            const crossrefURL = `https://api.crossref.org/works/${encodeURIComponent(doiIdentifier)}`;

            const controller = new AbortController();
            const timeoutId = setTimeout(() => controller.abort(), 10000); // 10 second timeout

            const response = await fetch(crossrefURL, {
                signal: controller.signal
            });

            clearTimeout(timeoutId);

            if (!response.ok) {
                if (response.status === 404) {
                    return null; // DOI not found
                }
                throw new Error(`CrossRef API returned status ${response.status}`);
            }

            const data = await response.json();

            if (!data.message) {
                return null;
            }

            const message = data.message;

            // Extract title (may be array)
            let title = '';
            if (message.title && message.title.length > 0) {
                title = message.title[0];
            }

            // Extract abstract if available
            let abstract = '';
            if (message.abstract) {
                abstract = message.abstract;
            }

            // Extract authors
            let authors = [];
            if (message.author) {
                authors = message.author.map(a => {
                    return `${a.given || ''} ${a.family || ''}`.trim();
                });
            }

            // Extract year
            let year = '';
            if (message.published && message.published['date-parts']) {
                year = message.published['date-parts'][0][0];
            } else if (message['published-print'] && message['published-print']['date-parts']) {
                year = message['published-print']['date-parts'][0][0];
            }

            return {
                title: title,
                abstract: abstract,
                authors: authors,
                year: year,
                doi: doiIdentifier
            };

        } catch (error) {
            console.error('Error fetching DOI metadata:', error);
            return null;
        }
    }

    async checkArxivURL(ref) {
        // Check if arXiv URL exists using arXiv API
        try {
            const arxivURL = ref.parsedData.arxivURL;
            const arxivID = ref.parsedData.arxivID;

            if (!arxivURL || !arxivID) {
                return {
                    status: 'unverified',
                    source: 'No arXiv URL',
                    details: 'No arXiv URL found to validate'
                };
            }

            // Try to fetch arXiv metadata using arXiv API
            // arXiv API supports HTTPS: https://export.arxiv.org/api/query
            const arxivAPIURL = `https://export.arxiv.org/api/query?id_list=${arxivID}`;

            let response = null;
            let usingProxy = false;

            // Try direct fetch first
            try {
                const controller = new AbortController();
                const timeoutId = setTimeout(() => controller.abort(), 10000); // 10 second timeout

                response = await fetch(arxivAPIURL, {
                    method: 'GET',
                    signal: controller.signal,
                    mode: 'cors', // Enable CORS
                    headers: {
                        'Accept': 'application/atom+xml'
                    }
                });

                clearTimeout(timeoutId);
            } catch (directError) {
                // If CORS error or network error, try with CORS proxy
                console.log('Direct arXiv API call failed, trying CORS proxy...', directError.message);

                try {
                    const corsProxyURL = `https://corsproxy.io/?${encodeURIComponent(arxivAPIURL)}`;
                    const controller = new AbortController();
                    const timeoutId = setTimeout(() => controller.abort(), 15000); // 15 second timeout for proxy

                    response = await fetch(corsProxyURL, {
                        method: 'GET',
                        signal: controller.signal
                    });

                    clearTimeout(timeoutId);
                    usingProxy = true;
                    console.log('Successfully fetched via CORS proxy');
                } catch (proxyError) {
                    console.error('CORS proxy also failed:', proxyError);
                    throw directError; // Throw original error
                }
            }

            if (!response.ok) {
                return {
                    status: 'suspicious',
                    source: 'arXiv Check Failed',
                    details: `Could not verify arXiv URL (HTTP ${response.status})`
                };
            }

            const xmlText = await response.text();

            // Parse XML response to check if paper exists
            // arXiv API returns XML with entry tags
            if (xmlText.includes('<entry>') && xmlText.includes('<title>')) {
                // Extract title from XML for comparison
                // Note: First <title> is feed title, we want the entry title (second occurrence)
                const titleMatch = xmlText.match(/<entry>[\s\S]*?<title>([^<]+)<\/title>/);
                let arxivTitle = titleMatch ? titleMatch[1].trim() : '';

                // Extract abstract from <summary> tag
                const summaryMatch = xmlText.match(/<summary>([^<]+)<\/summary>/);
                let arxivAbstract = summaryMatch ? summaryMatch[1].trim() : '';

                // Remove newlines and extra spaces from title
                arxivTitle = arxivTitle.replace(/\n/g, ' ').replace(/\s+/g, ' ');

                // Clean up abstract - preserve some formatting but remove excessive whitespace
                arxivAbstract = arxivAbstract.replace(/\n/g, ' ').replace(/\s+/g, ' ').trim();

                const referenceTitle = ref.parsedData.title;

                // Calculate title similarity
                const titleSimilarity = this.calculateTitleSimilarity(referenceTitle, arxivTitle);

                // Check if titles match (>70% similarity threshold)
                const proxyNote = usingProxy ? ' (via CORS proxy)' : '';

                if (titleSimilarity > 0.7) {
                    return {
                        status: 'valid',
                        source: 'arXiv Check',
                        details: `arXiv URL verified${proxyNote}. Matched title: "${arxivTitle.substring(0, 80)}${arxivTitle.length > 80 ? '...' : ''}"`,
                        arxivMetadata: {
                            title: arxivTitle,
                            abstract: arxivAbstract,
                            id: arxivID
                        },
                        titleMatch: true,
                        similarity: titleSimilarity
                    };
                } else {
                    // Title mismatch - possible fake reference
                    return {
                        status: 'suspicious',
                        source: 'arXiv Mismatch',
                        details: `⚠ MISMATCH${proxyNote}: Reference title differs from arXiv paper.\narXiv paper title: "${arxivTitle.substring(0, 100)}${arxivTitle.length > 100 ? '...' : ''}"\nSimilarity: ${(titleSimilarity * 100).toFixed(0)}%`,
                        arxivMetadata: {
                            title: arxivTitle,
                            abstract: arxivAbstract,
                            id: arxivID
                        },
                        titleMatch: false,
                        similarity: titleSimilarity
                    };
                }
            } else {
                return {
                    status: 'suspicious',
                    source: 'arXiv Not Found',
                    details: 'arXiv ID does not exist or paper not found'
                };
            }

        } catch (error) {
            console.error('arXiv validation error:', error);

            // Provide more helpful error messages
            let errorDetails = '';

            if (error.name === 'AbortError') {
                errorDetails = 'arXiv API request timed out. The API may be slow or unreachable. Please try again later or verify manually.';
            } else if (error.message.includes('Failed to fetch') || error.message.includes('Load failed') || error.message.includes('CORS')) {
                errorDetails = 'CORS policy blocked the request. This commonly occurs when testing from localhost (127.0.0.1:8000). Both direct API call and CORS proxy failed. Please verify the arXiv URL manually using the verification links below.';
            } else if (error.message.includes('NetworkError')) {
                errorDetails = 'Network connection failed. Please check your internet connection and try again.';
            } else {
                errorDetails = `Unable to verify arXiv URL: ${error.message}. Please use manual verification.`;
            }

            return {
                status: 'unverified',
                source: 'CORS Blocked',
                details: errorDetails,
                manualVerificationRequired: true
            };
        }
    }

    combineDualValidation(paperResult, doiResult, sourceType = 'DOI') {
        // Combine results from paper check and DOI/arXiv check
        // Detect title mismatches (likely fake references)

        const bothValid = paperResult.status === 'valid' && doiResult.status === 'valid';
        const anyUnverified = paperResult.status === 'unverified' || doiResult.status === 'unverified';
        const anySuspicious = paperResult.status === 'suspicious' || doiResult.status === 'suspicious';
        const hasTitleMismatch = doiResult.titleMatch === false;

        let overallStatus, overallSource, overallDetails;
        const checkName = sourceType === 'arXiv' ? 'arXiv' : 'DOI';

        // CRITICAL: Title mismatch means reference and source link point to different papers
        if (hasTitleMismatch) {
            overallStatus = 'suspicious';
            overallSource = 'FAKE REFERENCE DETECTED';
            overallDetails = `🚨 WARNING: Title mismatch! Referenced paper title does not match ${checkName}-linked paper. This may be a fabricated reference.`;
        } else if (bothValid && doiResult.titleMatch === true) {
            // Both checks passed AND titles match
            overallStatus = 'valid';
            overallSource = sourceType === 'arXiv' ? 'Paper & arXiv Verified' : 'Paper & DOI Verified';
            overallDetails = `✓ Paper found and ${checkName} verified with matching titles`;
        } else if (anyUnverified) {
            overallStatus = 'unverified';
            overallSource = 'Partial Validation';
            overallDetails = `Could not fully validate reference`;
        } else if (anySuspicious) {
            overallStatus = 'suspicious';
            overallSource = 'Partial Validation';
            overallDetails = `Issues found during validation`;
        }

        return {
            status: overallStatus,
            source: overallSource,
            details: overallDetails,
            paperCheck: paperResult,
            doiCheck: doiResult, // Keep name for backward compatibility, but works for arXiv too
            titleMismatch: hasTitleMismatch,
            sourceType: sourceType // Pass through source type for display
        };
    }

    calculateTitleSimilarity(str1, str2) {
        // Simple similarity calculation based on common words
        const words1 = str1.toLowerCase().split(/\s+/).filter(w => w.length > 3);
        const words2 = str2.toLowerCase().split(/\s+/).filter(w => w.length > 3);

        const commonWords = words1.filter(w => words2.includes(w));
        const similarity = (2 * commonWords.length) / (words1.length + words2.length);

        return similarity;
    }

    updateReferenceDisplay(ref) {
        const refElement = document.getElementById(`ref-${ref.id}`);
        if (refElement) {
            const newElement = this.createReferenceElement(ref);
            refElement.replaceWith(newElement);
        }
    }

    updateStatistics(valid, suspicious, unverified) {
        document.getElementById('validCount').textContent = valid;
        document.getElementById('suspiciousCount').textContent = suspicious;
        document.getElementById('unverifiedCount').textContent = unverified;
    }

    delay(ms) {
        return new Promise(resolve => setTimeout(resolve, ms));
    }

    escapeHtml(text) {
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }

    clearAll() {
        if (!confirm('Clear all data? This will reset everything.')) {
            return;
        }

        // Reset data
        this.references = [];
        this.validationResults = [];

        // Clear UI
        document.getElementById('textInput').value = '';
        document.getElementById('fileInput').value = '';
        document.getElementById('fileName').textContent = 'No file chosen';
        document.getElementById('resultsSection').innerHTML = `
            <div class="empty-state">
                <div class="empty-state-icon">📚</div>
                <p>No references extracted yet</p>
                <p style="font-size: 0.9em; margin-top: 10px;">Upload a file or paste text, then click "Extract References"</p>
            </div>
        `;

        // Hide statistics
        document.getElementById('statsSection').style.display = 'none';

        // Reset buttons
        document.getElementById('extractBtn').textContent = 'Extract References';
        document.getElementById('validateBtn').disabled = true;
        document.getElementById('validateBtn').textContent = 'Start Validation';
    }
}

// Initialize the application
document.addEventListener('DOMContentLoaded', () => {
    const app = new ReferenceValidator();
    // Make app instance globally accessible for re-validate button onclick handlers
    window.appInstance = app;
    console.log('Reference Validation Tool initialized');
});
