"use client";

export default function CustomButton({
  title,
  onClick,
  containerStyles = "",
  textStyles = "",
  isLoading = false,
  disabled = false,
  type = "button",
}) {
  return (
    <button type={type} onClick={onClick}
      disabled={disabled || isLoading}
      className={`w-full bg-secondbrown rounded-xl min-h-[56px] sm:min-h-[62px] flex cursor-pointer justify-center items-center transition-opacity duration-200 mt-2
        ${containerStyles} ${isLoading || disabled ? "opacity-80 cursor-not-allowed" : "hover:opacity-90"}`}>

      {isLoading ? (
        <span className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin"></span>
      ) : (
        <span className={`text-white font-pmedium text-medium ${textStyles}`}>
          {title}
        </span>
      )}

    </button>
  );
}