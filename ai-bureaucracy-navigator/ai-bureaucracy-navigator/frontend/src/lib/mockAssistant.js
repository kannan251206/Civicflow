import { classifyQuery } from '@/data/services'

/**
 * Fallback assistant reply generator when Anthropic API is not connected or in offline mode.
 * Handles both general conversational queries and civic service questions.
 */
export function getAssistantReply(query, lang) {
  const matches = classifyQuery(query)
  const top = matches[0]

  if (!top) {
    if (lang === 'ta') {
      return {
        matchedService: null,
        text: 'வணக்கம்! நான் உங்கள் சிவிக்ப்ளோ AI உதவியாளர். அரசு சேவைகள், திட்டங்கள், சான்றிதழ்கள் அல்லது பொதுவான எந்த கேள்வியையும் நீங்கள் என்னிடம் கேட்கலாம். நான் உங்களுக்கு எவ்வாறு உதவ முடியும்?',
      }
    }
    if (lang === 'hi') {
      return {
        matchedService: null,
        text: 'नमस्ते! मैं आपका सिविकफ्लो AI सहायक हूँ। आप मुझसे सरकारी सेवाओं, योजनाओं, दस्तावेज़ों या कोई भी सामान्य प्रश्न पूछ सकते हैं। मैं आपकी किस प्रकार सहायता कर सकता हूँ?',
      }
    }
    return {
      matchedService: null,
      text: 'Hello! I am your CivicFlow AI Assistant. You can ask me any question — from general knowledge, explanations, and advice to step-by-step guidance on Indian government services, welfare schemes, and official documentation. How can I help you today?',
    }
  }

  if (lang === 'ta') {
    return {
      matchedService: top,
      text: `சரி. நான் உங்களுக்கு ${top.name.ta || top.name.en} செயல்முறையில் வழிகாட்ட முடியும். கீழே தகுதி, தேவையான ஆவணங்கள் மற்றும் படிகளைக் காணலாம். இது AI வழிகாட்டுதல் — அரசு அதிகாரப்பூர்வ நடவடிக்கை அல்ல.`,
    }
  }

  if (lang === 'hi') {
    return {
      matchedService: top,
      text: `ज़रूर। मैं आपको ${top.name.hi ?? top.name.en} प्रक्रिया में मार्गदर्शन कर सकता हूँ। नीचे आपको पात्रता, आवश्यक दस्तावेज़ और रोडमैप मिलेगा। ध्यान दें — यह AI मार्गदर्शन है, आधिकारिक सरकारी कार्रवाई नहीं।`,
    }
  }

  return {
    matchedService: top,
    text: `Sure. I can guide you through the ${top.name.en} process. Below you'll find eligibility, required documents, and the step-by-step roadmap sourced from the demo knowledge base. Remember — this is AI Guidance, not an Official Government Action; you'll still submit on the official portal.`,
  }
}
