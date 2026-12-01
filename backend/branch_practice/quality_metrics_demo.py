
def calculate_accuracy(response, reference):
    """Check whether the response matches the reference answer."""
    return 100 if response.strip().lower() == reference.strip().lower() else 0


def calculate_relevance(response, keywords):
    if not keywords:
        raise ValueError("Keywords are required")

    matched = sum(
        1 for keyword in keywords
        if keyword.lower() in response.lower()
    )

    return (matched / len(keywords)) * 100


def calculate_completeness(response, required_points):
    """Check how many required points are covered."""

    if not required_points:
        raise ValueError("Required points are required")

    matched = sum(
        1 for point in required_points
        if point.lower() in response.lower()
    )

    return (matched / len(required_points)) * 100


# Sample AI response
reference_answer = "Git branches allow developers to work separately."

ai_response = "Git branches allow developers to work separately."

keywords = ["Git", "developers", "separately"]

required_points = ["Git branches", "developers", "separately"]


# Calculate metrics
accuracy = calculate_accuracy(ai_response, reference_answer)

relevance = calculate_relevance(ai_response, keywords)

completeness = calculate_completeness(ai_response, required_points)


# Display results
print("===== RESPONSE QUALITY METRICS =====")

print(f"Accuracy: {accuracy:.2f}%")

print(f"Relevance: {relevance:.2f}%")

print(f"Completeness: {completeness:.2f}%")
