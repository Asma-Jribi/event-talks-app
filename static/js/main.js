document.addEventListener('DOMContentLoaded', () => {
    // App State
    let releases = [];
    let selectedId = null;
    let searchQuery = '';
    let typeFilter = 'all';
    let selectedTemplate = 'standard';
    
    // DOM Cache
    const btnRefresh = document.getElementById('btn-refresh');
    const refreshSpinner = document.getElementById('refresh-spinner');
    const refreshIcon = document.getElementById('refresh-icon');
    const statusInfo = document.getElementById('status-info');
    
    const searchInput = document.getElementById('search-input');
    const filterGroup = document.getElementById('filter-group');
    const feedList = document.getElementById('feed-list');
    
    const sidebarSection = document.getElementById('sidebar-section');
    const sidebarBackdrop = document.getElementById('sidebar-backdrop');
    const composerPlaceholder = document.getElementById('composer-placeholder');
    const composerPanel = document.getElementById('composer-panel');
    
    const tweetTextarea = document.getElementById('tweet-text');
    const charCounter = document.getElementById('tweet-char-counter');
    const progressCircle = document.getElementById('progress-circle');
    const charCountText = document.getElementById('char-count-text');
    const btnShareTweet = document.getElementById('btn-share-tweet');
    const templateBtns = document.querySelectorAll('.template-btn');

    // Circular Progress Ring Initialization
    const circleRadius = 9;
    const circleCircumference = 2 * Math.PI * circleRadius; // ~56.548
    if (progressCircle) {
        progressCircle.style.strokeDasharray = `${circleCircumference} ${circleCircumference}`;
        progressCircle.style.strokeDashoffset = circleCircumference;
    }

    // Initialize App
    fetchReleases();

    // Event Listeners
    btnRefresh.addEventListener('click', () => {
        fetchReleases(true);
    });

    searchInput.addEventListener('input', (e) => {
        searchQuery = e.target.value.toLowerCase().trim();
        renderFeed();
    });

    filterGroup.addEventListener('click', (e) => {
        const badge = e.target.closest('.filter-badge');
        if (!badge) return;
        
        // Update active class
        filterGroup.querySelectorAll('.filter-badge').forEach(b => b.classList.remove('active'));
        badge.classList.add('active');
        
        typeFilter = badge.dataset.filter;
        renderFeed();
    });

    // Handle template changes
    templateBtns.forEach(btn => {
        btn.addEventListener('click', () => {
            templateBtns.forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            selectedTemplate = btn.dataset.template;
            
            // Re-draft with the new template
            const selectedItem = releases.find(r => r.id === selectedId);
            if (selectedItem) {
                draftTweet(selectedItem);
            }
        });
    });

    // Handle character input in tweet composer
    tweetTextarea.addEventListener('input', () => {
        updateCharCounter();
    });

    // Close sidebar on mobile clicking backdrop
    sidebarBackdrop.addEventListener('click', closeMobileSidebar);

    // Share on Twitter Button
    btnShareTweet.addEventListener('click', () => {
        const tweetContent = tweetTextarea.value.trim();
        if (!tweetContent) return;
        
        const twitterUrl = `https://twitter.com/intent/tweet?text=${encodeURIComponent(tweetContent)}`;
        window.open(twitterUrl, '_blank', 'noopener,noreferrer');
    });

    // Fetch Release Notes
    function fetchReleases(forceRefresh = false) {
        setLoadingState(true);
        
        let url = '/api/releases';
        if (forceRefresh) {
            url += '?refresh=true';
        }

        fetch(url)
            .then(res => {
                if (!res.ok) throw new Error(`HTTP error: ${res.status}`);
                return res.json();
            })
            .then(data => {
                if (data.success) {
                    releases = data.items;
                    statusInfo.innerHTML = `
                        <span>Last Synced:</span>
                        <span class="time">${data.last_updated}</span>
                    `;
                } else {
                    showErrorState(data.error || 'Failed to parse releases.');
                }
            })
            .catch(err => {
                console.error('Error fetching release notes:', err);
                showErrorState('Failed to load release notes. Please check your network connection.');
            })
            .finally(() => {
                setLoadingState(false);
                renderFeed();
            });
    }

    // Set UI loading state
    function setLoadingState(isLoading) {
        if (isLoading) {
            btnRefresh.classList.add('loading');
            btnRefresh.disabled = true;
            statusInfo.innerHTML = `<span>Fetching latest feeds...</span>`;
        } else {
            btnRefresh.classList.remove('loading');
            btnRefresh.disabled = false;
        }
    }

    // Show API / Connection Error
    function showErrorState(message) {
        statusInfo.innerHTML = `<span style="color: var(--color-issue)">Sync failed</span>`;
        feedList.innerHTML = `
            <div class="empty-state">
                <div class="empty-state-icon">⚠️</div>
                <h3>Error Loading Feed</h3>
                <p>${message}</p>
                <button class="btn btn-secondary" style="margin-top: 1rem;" onclick="location.reload()">Reload Page</button>
            </div>
        `;
    }

    // Render Feed List based on filters
    function renderFeed() {
        // If releases are empty and we are not in a loading state
        if (releases.length === 0) {
            feedList.innerHTML = `
                <div class="empty-state">
                    <div class="empty-state-icon">📡</div>
                    <h3>No release notes found</h3>
                    <p>Click Refresh to fetch from Google Cloud.</p>
                </div>
            `;
            return;
        }

        // Apply filters
        const filtered = releases.filter(item => {
            const matchesSearch = searchQuery === '' || 
                item.text_summary.toLowerCase().includes(searchQuery) ||
                item.date.toLowerCase().includes(searchQuery) ||
                item.type.toLowerCase().includes(searchQuery);
                
            const matchesFilter = typeFilter === 'all' || item.type.toLowerCase() === typeFilter;
            
            return matchesSearch && matchesFilter;
        });

        // Clear list
        feedList.innerHTML = '';

        if (filtered.length === 0) {
            feedList.innerHTML = `
                <div class="empty-state">
                    <div class="empty-state-icon">🔍</div>
                    <h3>No matching updates</h3>
                    <p>Try refining your search text or changing the category filter.</p>
                </div>
            `;
            return;
        }

        // Build list
        filtered.forEach(item => {
            const card = document.createElement('article');
            card.className = `release-card ${selectedId === item.id ? 'selected' : ''}`;
            card.dataset.id = item.id;
            card.setAttribute('tabindex', '0');
            card.setAttribute('role', 'button');
            
            // Format category class name
            const typeClass = item.type.toLowerCase();
            
            card.innerHTML = `
                <div class="card-header">
                    <div class="card-meta">
                        <span class="badge-type ${typeClass}">${item.type}</span>
                        <time class="card-date" datetime="${item.updated || ''}">
                            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                <rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect>
                                <line x1="16" y1="2" x2="16" y2="6"></line>
                                <line x1="8" y1="2" x2="8" y2="6"></line>
                                <line x1="3" y1="10" x2="21" y2="10"></line>
                            </svg>
                            ${item.date}
                        </time>
                    </div>
                    <div class="card-selector"></div>
                </div>
                <div class="card-body">
                    ${item.content_html}
                </div>
                ${item.link ? `
                <div class="source-link-wrapper">
                    <a href="${item.link}" target="_blank" rel="noopener noreferrer" class="source-link">
                        View official documentation 
                        <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <line x1="7" y1="17" x2="17" y2="7"></line>
                            <polyline points="7 7 17 7 17 17"></polyline>
                        </svg>
                    </a>
                </div>
                ` : ''}
            `;

            // Card click/selection handler
            const selectCard = () => {
                selectedId = item.id;
                
                // Update CSS classes
                document.querySelectorAll('.release-card').forEach(c => c.classList.remove('selected'));
                card.classList.add('selected');
                
                // Activate composer
                openComposer(item);
            };

            card.addEventListener('click', selectCard);
            card.addEventListener('keydown', (e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    selectCard();
                }
            });

            feedList.appendChild(card);
        });
    }

    // Open Composer for an item
    function openComposer(item) {
        composerPlaceholder.style.display = 'none';
        composerPanel.classList.add('active');
        
        draftTweet(item);
        
        // Show side panel on mobile
        if (window.innerWidth <= 992) {
            sidebarSection.classList.add('open');
            sidebarBackdrop.classList.add('active');
        }
    }

    function closeMobileSidebar() {
        sidebarSection.classList.remove('open');
        sidebarBackdrop.classList.remove('active');
    }

    // Build the draft tweet text intelligently
    function draftTweet(item) {
        const date = item.date;
        const type = item.type;
        const summary = item.text_summary;
        const link = item.link;

        let tweet = '';

        // We compute tweet drafts while considering character limit.
        // Links count as 23 characters on X. Let's reserve 23 characters for the link, plus spacing.
        const xLinkLen = 23;
        const charLimit = 280;

        if (selectedTemplate === 'standard') {
            // Template: 📢 BigQuery Update ([Date]): [Type] - [Summary] [Link]
            const prefix = `📢 BigQuery Update (${date}): ${type} - `;
            const suffix = ` ${link}`;
            
            // Available length for summary
            const maxSummaryLen = charLimit - prefix.length - xLinkLen - 1;
            const finalSummary = truncateText(summary, maxSummaryLen);
            
            tweet = `${prefix}${finalSummary}${suffix}`;
            
        } else if (selectedTemplate === 'bullet') {
            // Template: 🚀 New in BigQuery ([Date])! \n\n[Type]: [Summary]\n\n#BigQuery #GoogleCloud [Link]
            const prefix = `🚀 New in BigQuery (${date})!\n\n${type}: `;
            const suffix = `\n\n#BigQuery #GoogleCloud ${link}`;
            
            const maxSummaryLen = charLimit - prefix.length - suffix.length + link.length - xLinkLen;
            const finalSummary = truncateText(summary, maxSummaryLen);
            
            tweet = `${prefix}${finalSummary}${suffix}`;
            
        } else {
            // Template: Short style: BigQuery: [Summary] [Link]
            const prefix = `BigQuery: `;
            const suffix = ` ${link}`;
            
            const maxSummaryLen = charLimit - prefix.length - xLinkLen - 1;
            const finalSummary = truncateText(summary, maxSummaryLen);
            
            tweet = `${prefix}${finalSummary}${suffix}`;
        }

        tweetTextarea.value = tweet;
        updateCharCounter();
    }

    // Helper: Truncate text nicely at word boundaries
    function truncateText(str, maxLength) {
        if (str.length <= maxLength) return str;
        
        const truncated = str.substring(0, maxLength - 3);
        const lastSpace = truncated.lastIndexOf(' ');
        
        // Truncate at last space to avoid cut off words
        if (lastSpace > maxLength / 2) {
            return truncated.substring(0, lastSpace) + '...';
        }
        return truncated + '...';
    }

    // Update character counters and progress circle
    function updateCharCounter() {
        const text = tweetTextarea.value;
        
        // X.com counts urls as 23 characters regardless of actual link length
        // Let's replace any URL in the text with a 23-char mock to estimate character length correctly.
        const urlRegex = /https?:\/\/[^\s]+/g;
        let adjustedLength = text.length;
        const urls = text.match(urlRegex);
        if (urls) {
            urls.forEach(url => {
                adjustedLength = adjustedLength - url.length + 23;
            });
        }

        const maxLength = 280;
        const remaining = maxLength - adjustedLength;
        
        // Text display
        charCountText.textContent = remaining;

        // Visual alerts on counter
        charCounter.className = 'tweet-char-counter';
        if (remaining <= 20 && remaining > 0) {
            charCounter.classList.add('warning');
        } else if (remaining <= 0) {
            charCounter.classList.add('danger');
        }

        // Circular progress wheel
        if (progressCircle) {
            const percent = Math.min(100, (adjustedLength / maxLength) * 100);
            const offset = circleCircumference - (percent / 100) * circleCircumference;
            progressCircle.style.strokeDashoffset = offset;

            // Stroke color
            if (remaining <= 0) {
                progressCircle.style.stroke = '#ef4444'; // Red
            } else if (remaining <= 20) {
                progressCircle.style.stroke = '#eab308'; // Yellow
            } else {
                progressCircle.style.stroke = '#1d9bf0'; // Blue
            }
        }

        // Disable tweet share if empty or over limit
        if (adjustedLength === 0 || remaining < 0) {
            btnShareTweet.disabled = true;
        } else {
            btnShareTweet.disabled = false;
        }
    }
});
